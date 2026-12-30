package com.sb24.asanzeman.auth.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.auth.domain.model.OtpChallenge;
import com.sb24.asanzeman.support.H2Auth;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Real SQL on in-memory H2. */
class JdbcOtpChallengeStoreTest {

    private static final Instant NOW = Instant.parse("2026-11-23T10:00:00Z");
    private static final Duration LOCKOUT = Duration.ofMinutes(15);
    private static final String CODE = "1000000011";

    private final JdbcClient jdbc = H2Auth.newDatabase();
    private final JdbcOtpChallengeStore store = new JdbcOtpChallengeStore(jdbc);

    private OtpChallenge challenge() {
        return new OtpChallenge(UUID.randomUUID(), CODE, "09121234567", "otp-1", UUID.randomUUID(), NOW, false);
    }

    @Test
    void aSavedChallengeIsFoundWithAllItsDetails() {
        OtpChallenge saved = challenge();

        store.save(saved);

        assertThat(store.find(saved.id())).contains(saved);
    }

    @Test
    void onlyTheCodesSentBeforeTheLimitAreDeleted() {
        OtpChallenge old = new OtpChallenge(UUID.randomUUID(), CODE, "09121234567", "otp-0", UUID.randomUUID(),
                NOW.minusSeconds(100), false);
        OtpChallenge fresh = challenge();
        store.save(old);
        store.save(fresh);

        assertThat(store.deleteSentBefore(NOW)).isEqualTo(1);

        assertThat(store.find(old.id())).isEmpty();
        assertThat(store.find(fresh.id())).isPresent();
        assertThat(store.deleteSentBefore(NOW)).isZero();
    }

    @Test
    void anUnknownChallengeIsNotFound() {
        assertThat(store.find(UUID.randomUUID())).isEmpty();
    }

    @Test
    void aCodeCanBeUsedOnlyOnce() {
        OtpChallenge saved = challenge();
        store.save(saved);

        assertThat(store.markVerified(saved.id())).isTrue();
        assertThat(store.markVerified(saved.id())).isFalse();
        assertThat(store.find(saved.id()).orElseThrow().verified()).isTrue();
        assertThat(store.markVerified(UUID.randomUUID())).isFalse();
    }

    /** One checked code that was wrong: its attempt is counted first, then the lockout is decided. */
    private boolean wrongCode(String code) {
        assertThat(store.reserveAttempt(code, NOW, 3)).isTrue();
        return store.lockIfReached(code, NOW, 3, LOCKOUT);
    }

    private int attempts(String code) {
        return jdbc.sql("SELECT wrong_attempts FROM otp_lockout WHERE national_code = :c")
                .param("c", code).query(Integer.class).single();
    }

    @Test
    void wrongCodesLockTheCustomerAtTheLimitAndTheCountStartsAgain() {
        assertThat(wrongCode(CODE)).isFalse();
        assertThat(wrongCode(CODE)).isFalse();
        assertThat(store.isLocked(CODE, NOW)).isFalse();

        assertThat(wrongCode(CODE)).isTrue();

        assertThat(store.isLocked(CODE, NOW)).isTrue();
        assertThat(store.isLocked(CODE, NOW.plus(LOCKOUT).minusSeconds(1))).isTrue();
        assertThat(store.isLocked(CODE, NOW.plus(LOCKOUT))).isFalse();
        assertThat(attempts(CODE)).isZero();
    }

    @Test
    void aLockedCustomerGetsNoAttemptUntilTheLockoutEnds() {
        wrongCode(CODE);
        wrongCode(CODE);
        wrongCode(CODE);

        assertThat(store.reserveAttempt(CODE, NOW, 3)).isFalse();
        assertThat(store.reserveAttempt(CODE, NOW.plus(LOCKOUT).minusSeconds(1), 3)).isFalse();
        assertThat(attempts(CODE)).isZero(); // a refused attempt is not counted

        assertThat(store.reserveAttempt(CODE, NOW.plus(LOCKOUT), 3)).isTrue();
    }

    @Test
    void guessesSentInParallelGetNoMoreAttemptsThanTheLimit() {
        // three codes are being checked and none has an answer yet: a fourth is refused
        assertThat(store.reserveAttempt(CODE, NOW, 3)).isTrue();
        assertThat(store.reserveAttempt(CODE, NOW, 3)).isTrue();
        assertThat(store.reserveAttempt(CODE, NOW, 3)).isTrue();

        assertThat(store.reserveAttempt(CODE, NOW, 3)).isFalse();
        assertThat(attempts(CODE)).isEqualTo(3);
    }

    @Test
    void anAttemptWhoseCodeWasNotCheckedIsGivenBack() {
        store.reserveAttempt(CODE, NOW, 3);
        store.reserveAttempt(CODE, NOW, 3);

        store.releaseAttempt(CODE);

        assertThat(attempts(CODE)).isEqualTo(1);
        store.releaseAttempt(CODE);
        store.releaseAttempt(CODE); // never below zero
        assertThat(attempts(CODE)).isZero();
        store.releaseAttempt("1000000044"); // an unknown customer is fine
    }

    @Test
    void theCountBelongsToTheCustomerNotToTheirCodes() {
        wrongCode(CODE);
        wrongCode("1000000028");

        assertThat(attempts(CODE)).isEqualTo(1);
        assertThat(store.isLocked("1000000028", NOW)).isFalse();
    }

    @Test
    void aRightCodeEndsTheCount() {
        wrongCode(CODE);
        wrongCode(CODE);

        store.clearWrong(CODE);

        assertThat(wrongCode(CODE)).isFalse();
        assertThat(wrongCode(CODE)).isFalse();
    }
    @Test
    void anUnknownCustomerIsNotLockedAndClearingThemIsFine() {
        assertThat(store.isLocked("1000000044", NOW)).isFalse();
        store.clearWrong("1000000044");
    }
}
