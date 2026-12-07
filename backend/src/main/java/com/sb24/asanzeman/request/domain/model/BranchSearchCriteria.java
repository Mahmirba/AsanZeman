package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;
import java.util.Set;

/**
 * What the branch looks for (SRS UC-AZS-10, 12 and 14). {@code branchCode} is the user's branch: they see the requests of
 * that branch and of the branches it replaced (4.4); {@code null} means every branch (an admin). Only the requests that
 * reached the branch can be listed, so {@code statuses} never holds {@code REGISTERED_AT_AGENCY}; an empty set means the
 * inbox: the three statuses of work in progress.
 *
 * @param types       the request kinds (issuance, revocation): the two review queues and the report; empty means both
 * @param name        part of the customer's full name
 * @param agencyCodes the agencies' 4-digit codes (the report's agency list); empty means every agency
 */
public record BranchSearchCriteria(String branchCode, Set<RequestStatus> statuses, String customerCode,
        String customerCif, String trackingCode, Instant registeredFrom, Instant registeredTo, Set<RequestType> types,
        String name, Set<String> agencyCodes) {

    /** The inbox: waiting, in review, in action. */
    public static final Set<RequestStatus> INBOX = Set.of(RequestStatus.PENDING_BRANCH_REVIEW,
            RequestStatus.UNDER_REVIEW, RequestStatus.UNDER_ACTION);

    public BranchSearchCriteria {
        statuses = statuses == null || statuses.isEmpty() ? INBOX : Set.copyOf(statuses);
        types = types == null ? Set.of() : Set.copyOf(types);
        agencyCodes = agencyCodes == null ? Set.of() : Set.copyOf(agencyCodes);
        if (statuses.contains(RequestStatus.REGISTERED_AT_AGENCY)) {
            throw new InvalidRequestDataException("a request that has not reached the branch cannot be listed");
        }
        if (registeredFrom != null && registeredTo != null && registeredTo.isBefore(registeredFrom)) {
            throw new InvalidRequestDataException("the end of the date range is before its start");
        }
    }

    /** A search over both kinds of request, every agency and any name. */
    public BranchSearchCriteria(String branchCode, Set<RequestStatus> statuses, String customerCode, String customerCif,
            String trackingCode, Instant registeredFrom, Instant registeredTo) {
        this(branchCode, statuses, customerCode, customerCif, trackingCode, registeredFrom, registeredTo, null, null,
                null);
    }

    /** The same search limited to one branch, or to none ({@code null}, an admin). */
    public BranchSearchCriteria forBranch(String branch) {
        return new BranchSearchCriteria(branch, statuses, customerCode, customerCif, trackingCode, registeredFrom,
                registeredTo, types, name, agencyCodes);
    }
}
