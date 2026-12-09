package com.sb24.asanzeman.request.application;

import com.sb24.asanzeman.request.domain.model.AgencyInfo;
import com.sb24.asanzeman.request.domain.model.AgencyNotActiveException;
import com.sb24.asanzeman.request.domain.model.CancelOutcome;
import com.sb24.asanzeman.request.domain.model.Request;
import com.sb24.asanzeman.request.domain.model.RequestNotFoundException;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.request.domain.model.Review;
import com.sb24.asanzeman.request.domain.model.ReviewLock;
import com.sb24.asanzeman.request.domain.model.RevocationAlreadyRequestedException;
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
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 4.2, D66: the agency's one action, decided under the row lock. The request is read with {@code FOR UPDATE NOWAIT},
 * so if a branch user acts on it at the same moment, one of the two goes first and the other sees the new status.
 *
 * <ul>
 *   <li>Nobody at the branch has taken it (registered, or waiting in the branch's queue): «انصراف», the request is
 *       cancelled at once and the customer gets an SMS.</li>
 *   <li>A branch user is working on it («در حال اقدام»): a revocation request is created, already held by that user
 *       (D17, D66); the request becomes «در انتظار بررسی درخواست ابطال ضمانت‌نامه» and keeps its holder, so a rejected
 *       revocation gives it back to them.</li>
 *   <li>Issued: a revocation request is created and waits in the branch's queue, and the guarantee becomes «در انتظار
 *       بررسی درخواست ابطال ضمانت‌نامه» (D65). A second revocation while one is open is refused.</li>
 *   <li>Anything finished, and a revocation request itself, has nothing to cancel: 409.</li>
 * </ul>
 */
@Service
@Transactional
public class CancelRequestService implements CancelRequestUseCase {

    static final String ENTITY = "REQUEST";

    private final ReviewRepositoryPort reviews;
    private final AgencyRegistryPort agencies;
    private final TrackingCodeGenerator trackingCodes;
    private final CustomerNotifierPort notifier;
    private final RecordAuditUseCase audit;
    private final Clock clock;

    public CancelRequestService(ReviewRepositoryPort reviews, AgencyRegistryPort agencies,
            TrackingCodeGenerator trackingCodes, CustomerNotifierPort notifier, RecordAuditUseCase audit, Clock clock) {
        this.reviews = reviews;
        this.agencies = agencies;
        this.trackingCodes = trackingCodes;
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
        if (request.needsRevocation()) {
            return requestRevocation(command, review, now);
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

    private CancelRequestResult requestRevocation(CancelRequestCommand command, Review review, Instant now) {
        if (review.revocationOpen()) {
            throw new RevocationAlreadyRequestedException();
        }
        Request issuance = review.request();
        AgencyInfo agency = agencies.find(command.agencyId()).filter(AgencyInfo::active)
                .orElseThrow(AgencyNotActiveException::new);
        // a request in action goes straight to its holder (D17, D66); an issued guarantee, held by nobody, to the queue
        ReviewLock holder = review.lock();
        ReviewLock lock = holder == null ? null
                : new ReviewLock(holder.holderId(), holder.holderName(), now, now);
        Request revocation = issuance.requestRevocation(UUID.randomUUID(),
                trackingCodes.next(issuance.branchCode(), agency.code()),
                lock == null ? RequestStatus.PENDING_BRANCH_REVIEW : RequestStatus.UNDER_ACTION, command.actor(), now);
        reviews.insertRevocation(revocation, issuance.id(), lock);
        Request waiting = issuance.awaitingRevocation();
        reviews.save(issuance.id(), waiting.status(), holder, now);
        audit.record(new AuditEntry(command.agencyId(), command.actor(), "AGENCY", ENTITY, issuance.id(),
                "REQUEST_REVOCATION", issuance.status().name(), waiting.status().name(),
                "revocation " + revocation.trackingCode().value(), command.clientIp(), command.userAgent(), null));
        return new CancelRequestResult(revocation.id(), CancelOutcome.REVOCATION_REQUESTED, revocation.status());
    }
}
