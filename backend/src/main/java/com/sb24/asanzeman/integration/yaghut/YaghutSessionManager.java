package com.sb24.asanzeman.integration.yaghut;

import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The Asan Zeman <b>technical account</b>'s Yaghut session (5.4, D35): one per application instance, in memory. Used
 * for the branch side and {@code BranchSyncJob}. Agency and customer sessions are not managed here: they belong to
 * the user's own Asan Zeman session and cannot be renewed, because their password is never stored.
 *
 * <ul>
 *   <li>The session is reused until it is missing, its {@code sessionExpirationDate} has passed, or Yaghut answers
 *       {@code InvalidSessionWSException}. There is no early refresh.</li>
 *   <li>When several callers need a login at once, only one {@code loginStatic} is sent (a {@link ReentrantLock},
 *       which suits virtual threads).</li>
 *   <li>On {@code InvalidSessionWSException} the session is dropped, a new login is made once and the call is
 *       repeated once.</li>
 *   <li>A refused login of this account is a configuration error: ops is alerted and nothing is retried, so the
 *       account is not locked by repeated wrong passwords.</li>
 *   <li>D87: a caller waits at most {@link #LOCK_WAIT} for another caller's login and stops waiting when it is
 *       interrupted. A failed login is remembered for {@link #FAILURE_HOLD}: the callers that waited for it, and
 *       those arriving meanwhile, fail at once instead of each sending its own login to a Yaghut that is down.</li>
 * </ul>
 */
public class YaghutSessionManager {

    /** How long a caller waits for another caller's login before giving up (D87). */
    static final Duration LOCK_WAIT = Duration.ofSeconds(10);
    /** How long a failed login is remembered, so nobody logs in to the failing Yaghut again meanwhile (D87). */
    static final Duration FAILURE_HOLD = Duration.ofSeconds(5);

    private static final Logger log = LoggerFactory.getLogger(YaghutSessionManager.class);

    private final YaghutClient client;
    private final String username;
    private final String password;
    private final Clock clock;
    private final Duration lockWait;
    private final ReentrantLock lock = new ReentrantLock();
    private volatile YaghutSession session;
    /** The last failed login and until when it is given to callers without a new login; guarded by {@link #lock}. */
    private RuntimeException failure;
    private Instant failedUntil = Instant.MIN;

    public YaghutSessionManager(YaghutClient client, String username, String password, Clock clock) {
        this(client, username, password, clock, LOCK_WAIT);
    }

    YaghutSessionManager(YaghutClient client, String username, String password, Clock clock, Duration lockWait) {
        this.client = client;
        this.username = username;
        this.password = password;
        this.clock = clock;
        this.lockWait = lockWait;
    }

    /**
     * Runs {@code action} with the technical account's session.
     *
     * @throws TemporarilyUnavailableException when Yaghut is unavailable, the account's login is refused, the
     *         session is refused again right after a fresh login, or access to the service is denied
     * @throws YaghutException for the faults the caller decides on (e.g. {@code InvalidCustomerWSException})
     */
    public <T> T withTechnicalSession(Function<YaghutSession, T> action) {
        YaghutSession used = session();
        try {
            return action.apply(used);
        } catch (YaghutException e) {
            if (e.fault() != YaghutException.Fault.INVALID_SESSION) {
                throw refuse(e);
            }
            discard(used);
        }
        try {
            return action.apply(session());
        } catch (YaghutException e) {
            throw refuse(e);
        }
    }

    /** Faults that are a technical problem for the technical account; every other fault is the caller's. */
    private static RuntimeException refuse(YaghutException e) {
        boolean technical = e.fault() == YaghutException.Fault.INVALID_SESSION
                || e.fault() == YaghutException.Fault.SERVICE_ACCESS_DENIED;
        return technical ? new TemporarilyUnavailableException(YaghutClient.SERVICE, e) : e;
    }

    private YaghutSession session() {
        YaghutSession current = session;
        if (current != null && !current.expired(clock)) {
            return current;
        }
        acquire();
        try {
            current = session;
            if (current != null && !current.expired(clock)) {
                return current;
            }
            if (clock.instant().isBefore(failedUntil)) {
                throw new TemporarilyUnavailableException(YaghutClient.SERVICE, failure);
            }
            YaghutSession fresh;
            try {
                fresh = login();
            } catch (RuntimeException e) {
                failure = e;
                failedUntil = clock.instant().plus(FAILURE_HOLD);
                throw e;
            }
            session = fresh;
            return fresh;
        } finally {
            lock.unlock();
        }
    }

    private void acquire() {
        try {
            if (!lock.tryLock(lockWait.toMillis(), TimeUnit.MILLISECONDS)) {
                log.warn("gave up waiting {} for another caller's Yaghut technical login", lockWait);
                throw new TemporarilyUnavailableException(YaghutClient.SERVICE, null);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new TemporarilyUnavailableException(YaghutClient.SERVICE, e);
        }
    }

    private YaghutSession login() {
        try {
            return client.thirdpartyLogin(username, password).session();
        } catch (YaghutException e) {
            log.error("Yaghut refused the technical account, check azs.yaghut.technical-user: {}",
                    e.getMessage());
            throw new TemporarilyUnavailableException(YaghutClient.SERVICE, e);
        }
    }

    /** Drops {@code used} only if it is still the current session, so a newer one made by another caller stays. */
    private void discard(YaghutSession used) {
        acquire();
        try {
            if (session == used) {
                session = null;
            }
        } finally {
            lock.unlock();
        }
    }
}
