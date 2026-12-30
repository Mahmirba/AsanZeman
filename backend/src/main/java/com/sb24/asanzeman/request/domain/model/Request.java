package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.Rials;
import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * A request for a travel-return guarantee (4, D52). Registration makes it {@code REGISTERED_AT_AGENCY}; from there it
 * moves through its statuses, its revocation included (D73): a revocation is a stage of the request, with the same
 * tracking code, not a request of its own. The record is immutable: a transition returns a new instance.
 *
 * @param agencyId     the registering agency
 * @param branchCode   the branch chosen, as Yaghut writes it
 * @param amount       the guarantee amount in rials, 1 to 16 digits
 * @param dueDate      تاریخ سررسید; information only, nothing happens when it passes (D19)
 * @param registeredBy the registering user's name, for the audit trail
 */
public record Request(
        UUID id,
        TrackingCode trackingCode,
        RequestStatus status,
        UUID agencyId,
        String branchCode,
        Rials amount,
        LocalDate dueDate,
        CustomerSnapshot customer,
        List<Companion> companions,
        String registeredBy,
        Instant registeredAt) {

    public static final int MAX_COMPANIONS = 5;
    public static final long MAX_AMOUNT = 9_999_999_999_999_999L;
    public static final int MIN_CUSTOMER_AGE = 18;

    public Request {
        companions = List.copyOf(companions);
    }

    /**
     * The agency's «انصراف» (4.2, D73): a request nobody at the branch has taken yet is cancelled at once.
     *
     * @throws RevocationNotAvailableException     a branch user is working on it: the agency can do nothing until they
     *                                             finish
     * @throws RevocationAlreadyRequestedException its revocation is already with the branch
     * @throws RequestNotCancellableException      issued (only a revocation undoes it), or already finished
     */
    public Request cancelByAgency() {
        return switch (status) {
            case REGISTERED_AT_AGENCY, PENDING_BRANCH_REVIEW -> withStatus(RequestStatus.CANCELLED);
            case UNDER_ACTION -> throw new RevocationNotAvailableException();
            case REVOCATION_PENDING, REVOCATION_UNDER_ACTION -> throw new RevocationAlreadyRequestedException();
            case ISSUED, REJECTED, CANCELLED, REVOKED -> throw new RequestNotCancellableException();
        };
    }

    /** The customer's inquiries run while the request is still at the agency's step (5.1). */
    public boolean canBeInquired() {
        return status == RequestStatus.REGISTERED_AT_AGENCY;
    }

    /** The customer did not complete the request in time: it is rejected (7-day rule, 4.2). */
    public Request expired() {
        if (!canBeInquired()) {
            throw new RequestNotInquirableException();
        }
        return withStatus(RequestStatus.REJECTED);
    }

    /**
     * A negative inquiry rejects the request (D3, 5.1).
     *
     * @throws RequestNotInquirableException the request is no longer waiting for its inquiries
     */
    public Request rejectedByInquiry() {
        if (!canBeInquired()) {
            throw new RequestNotInquirableException();
        }
        return withStatus(RequestStatus.REJECTED);
    }

    /**
     * The customer's final submit (SRS step 15): the request goes to the branch, «در انتظار بررسی». The caller has
     * checked that the inquiries passed and the collateral was chosen.
     *
     * @throws RequestNotSubmittableException the request is not waiting at the agency's step
     */
    public Request submitted() {
        if (!canBeInquired()) {
            throw new RequestNotSubmittableException("the request is " + status);
        }
        return withStatus(RequestStatus.PENDING_BRANCH_REVIEW);
    }

    // ---- the agency's revocation (4.2, D73) ------------------------------------------------------------------------

    /** Only an issued guarantee is revoked; anything earlier is withdrawn, or, while the branch works on it, neither. */
    public boolean needsRevocation() {
        return status == RequestStatus.ISSUED;
    }

    /** No branch user has taken it yet, so the agency's action is «انصراف» (4.2, D73). */
    public boolean withdrawable() {
        return status == RequestStatus.REGISTERED_AT_AGENCY || status == RequestStatus.PENDING_BRANCH_REVIEW;
    }

    /**
     * «ثبت درخواست ابطال»: the issued guarantee waits for the branch to revoke it, «در انتظار بررسی درخواست ابطال
     * ضمانت‌نامه» (D65, D73).
     *
     * @throws RevocationNotAvailableException     a branch user is working on it
     * @throws RevocationAlreadyRequestedException its revocation is already with the branch
     * @throws RequestNotCancellableException      not issued: there is nothing to revoke
     */
    public Request revocationRequested() {
        return switch (status) {
            case ISSUED -> withStatus(RequestStatus.REVOCATION_PENDING);
            case UNDER_ACTION -> throw new RevocationNotAvailableException();
            case REVOCATION_PENDING, REVOCATION_UNDER_ACTION -> throw new RevocationAlreadyRequestedException();
            case REGISTERED_AT_AGENCY, PENDING_BRANCH_REVIEW, REJECTED, CANCELLED, REVOKED ->
                    throw new RequestNotCancellableException();
        };
    }

    /** The branch is on the revocation stage: waiting for it, or working on it. Its rejection reasons are that list. */
    public boolean inRevocation() {
        return status == RequestStatus.REVOCATION_PENDING || status == RequestStatus.REVOCATION_UNDER_ACTION;
    }

    /** A branch user holds it: «در حال اقدام» or «در حال اقدام ابطال». The idle release looks only at these. */
    public boolean inAction() {
        return status == RequestStatus.UNDER_ACTION || status == RequestStatus.REVOCATION_UNDER_ACTION;
    }

    // ---- the branch's work (4.1, 4.2, D73) -------------------------------------------------------------------------

    /** «اقدام»: the branch user takes the request, or its revocation, and works on it (D66, D73). */
    Request reviewStarted() {
        return switch (status) {
            case PENDING_BRANCH_REVIEW -> withStatus(RequestStatus.UNDER_ACTION);
            case REVOCATION_PENDING -> withStatus(RequestStatus.REVOCATION_UNDER_ACTION);
            default -> throw notHere("waiting in a branch queue");
        };
    }

    /** «رد درخواست صدور»: the request ends; «رد درخواست ابطال»: the guarantee is issued again (D73). */
    Request rejectedByBranch() {
        return switch (status) {
            case UNDER_ACTION -> withStatus(RequestStatus.REJECTED);
            case REVOCATION_UNDER_ACTION -> withStatus(RequestStatus.ISSUED);
            default -> throw notHere("in action");
        };
    }

    /** The guarantee number was entered: «صادر شده». */
    Request issued() {
        return step(RequestStatus.UNDER_ACTION, RequestStatus.ISSUED);
    }

    /** The branch revoked the guarantee in Farangin and confirmed it: «ابطال شده». */
    Request revoked() {
        return step(RequestStatus.REVOCATION_UNDER_ACTION, RequestStatus.REVOKED);
    }

    /** «لغو اقدام», an auto-release or an admin release: back to the queue it was taken from. */
    Request releasedToBranch() {
        return switch (status) {
            case UNDER_ACTION -> withStatus(RequestStatus.PENDING_BRANCH_REVIEW);
            case REVOCATION_UNDER_ACTION -> withStatus(RequestStatus.REVOCATION_PENDING);
            default -> throw notHere("in action");
        };
    }

    private Request step(RequestStatus from, RequestStatus to) {
        if (status != from) {
            throw new RequestNotReviewableException("the request is " + status + ", not " + from);
        }
        return withStatus(to);
    }

    private RequestNotReviewableException notHere(String needed) {
        return new RequestNotReviewableException("the request is " + status + ", not " + needed);
    }

    private Request withStatus(RequestStatus newStatus) {
        return new Request(id, trackingCode, newStatus, agencyId, branchCode, amount, dueDate, customer, companions,
                registeredBy, registeredAt);
    }

    /**
     * Registers a request (SRS UC-AZS-8).
     *
     * @param today the registration day, for the 18-year check
     * @throws CustomerNotActualException      the customer is not a natural person
     * @throws CustomerUnderageException       the customer is under 18
     * @throws CustomerMobileMissingException  the bank has no mobile number for the customer
     * @throws InvalidRequestDataException     a field breaks an SRS rule
     * @throws TemporarilyUnavailableException Yaghut gave no birth date, so the age cannot be checked
     */
    public static Request register(UUID id, TrackingCode trackingCode, UUID agencyId, String branchCode, Rials amount,
            LocalDate dueDate, CustomerSnapshot customer, List<Companion> companions, String registeredBy,
            Instant registeredAt, LocalDate today) {
        if (branchCode == null || branchCode.isBlank()) {
            throw new InvalidRequestDataException("a branch is required");
        }
        if (amount == null || amount.isZero() || amount.value() > MAX_AMOUNT) {
            throw new InvalidRequestDataException("the amount must be 1 to 16 digits");
        }
        if (dueDate == null) {
            throw new InvalidRequestDataException("the due date is required");
        }
        if (companions.size() > MAX_COMPANIONS) {
            throw new InvalidRequestDataException("at most " + MAX_COMPANIONS + " companions");
        }
        customer.requireEligible(today);
        if (customer.mobile() == null || customer.mobile().isBlank()) {
            throw new CustomerMobileMissingException();
        }
        return new Request(id, trackingCode, RequestStatus.REGISTERED_AT_AGENCY, agencyId, branchCode, amount, dueDate,
                customer, companions, registeredBy, registeredAt);
    }
}
