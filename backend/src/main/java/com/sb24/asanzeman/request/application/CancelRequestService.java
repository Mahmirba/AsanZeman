package com.sb24.asanzeman.request.application;

import com.sb24.asanzeman.request.domain.model.AgencyAction;
import com.sb24.asanzeman.request.domain.model.AgencyInfo;
import com.sb24.asanzeman.request.domain.model.AgencyNotActiveException;
import com.sb24.asanzeman.request.domain.model.CancelOutcome;
import com.sb24.asanzeman.request.domain.model.Request;
import com.sb24.asanzeman.request.domain.model.RequestActionChangedException;
import com.sb24.asanzeman.request.domain.model.RequestNotFoundException;
import com.sb24.asanzeman.request.domain.model.Review;
import com.sb24.asanzeman.request.domain.port.in.CancelRequestCommand;
import com.sb24.asanzeman.request.domain.port.in.CancelRequestResult;
import com.sb24.asanzeman.request.domain.port.in.CancelRequestUseCase;
import com.sb24.asanzeman.request.domain.port.out.AgencyRegistryPort;
import com.sb24.asanzeman.request.domain.port.out.CustomerNotifierPort;
import com.sb24.asanzeman.request.domain.port.out.ReviewRepositoryPort;
import com.sb24.asanzeman.shared.audit.domain.model.AuditEntry;
import com.sb24.asanzeman.shared.audit.domain.port.in.RecordAuditUseCase;
import com.sb24.asanzeman.shared.model.JalaliDate;
import java.time.Clock;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 4.2, D73: the agency's one action, decided under the row lock. The request is read with {@code FOR UPDATE NOWAIT},
 * so if a branch user acts on it at the same moment, one of the two goes first and the other sees the new status.
 *
 * <ul>
 *   <li>Nobody at the branch has taken it (registered, or waiting in the branch's queue): «انصراف», the request is
 *       cancelled at once and the customer gets an SMS.</li>
 *   <li>Issued: «ثبت درخواست ابطال», the request becomes «در انتظار بررسی درخواست ابطال ضمانت‌نامه» and waits in the
 *       branch's revocation queue, with the same tracking code. A second revocation while one is open is refused.</li>
 *   <li>A branch user is working on it («در حال اقدام»): nothing, until they finish: 409.</li>
 *   <li>Anything finished has nothing to cancel: 409.</li>
 * </ul>
 *
 * <p>D86: the command names the action the agency confirmed. «انصراف» on a request issued meanwhile, or «ابطال» on one
 * not issued, is a 409 {@code request.action-changed} and nothing changes.
 */
@Service
@Transactional
public class CancelRequestService implements CancelRequestUseCase {

    static final String ENTITY = "REQUEST";

    private final ReviewRepositoryPort reviews;
    private final AgencyRegistryPort agencies;
    private final CustomerNotifierPort notifier;
    private final RecordAuditUseCase audit;
    private final Clock clock;

    public CancelRequestService(ReviewRepositoryPort reviews, AgencyRegistryPort agencies,
            CustomerNotifierPort notifier, RecordAuditUseCase audit, Clock clock) {
        this.reviews = reviews;
        this.agencies = agencies;
        this.notifier = notifier;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public CancelRequestResult cancel(CancelRequestCommand command) {
        Review review = reviews.findForUpdate(command.requestId())
                .filter(r -> r.request().agencyId().equals(command.agencyId()))
                .orElseThrow(RequestNotFoundException::new);
        Request request = review.request();
        Instant now = clock.instant();
        // D86: the agency confirmed one action; if the status changed since, nothing happens
        boolean revoke = command.action() == AgencyAction.REVOKE;
        if (request.needsRevocation()) {
            if (!revoke) {
                throw new RequestActionChangedException();
            }
            return requestRevocation(command, request, now);
        }
        if (revoke && request.withdrawable()) {
            throw new RequestActionChangedException();
        }
        Request cancelled = request.cancelByAgency();
        reviews.save(request.id(), cancelled.status(), null, now);
        String sentDate = JalaliDate.ofInstant(now).toSlashed();
        notifier.requestCancelled(request.id(), request.customer().mobile(), command.agencyName(), sentDate);
        audit.record(new AuditEntry(command.agencyId(), command.actor(), "AGENCY", ENTITY, request.id(),
                "CANCEL", request.status().name(), cancelled.status().name(), null, command.clientIp(),
                command.userAgent(), null));
        return new CancelRequestResult(request.id(), CancelOutcome.CANCELLED, cancelled.status());
    }

    private CancelRequestResult requestRevocation(CancelRequestCommand command, Request issued, Instant now) {
        agencies.find(command.agencyId()).filter(AgencyInfo::active).orElseThrow(AgencyNotActiveException::new);
        Request waiting = issued.revocationRequested();
        reviews.save(issued.id(), waiting.status(), null, now);
        reviews.recordRevocationRequest(issued.id(), command.actor(), now);
        audit.record(new AuditEntry(command.agencyId(), command.actor(), "AGENCY", ENTITY, issued.id(),
                "REQUEST_REVOCATION", issued.status().name(), waiting.status().name(), null, command.clientIp(),
                command.userAgent(), null));
        return new CancelRequestResult(issued.id(), CancelOutcome.REVOCATION_REQUESTED, waiting.status());
    }
}
