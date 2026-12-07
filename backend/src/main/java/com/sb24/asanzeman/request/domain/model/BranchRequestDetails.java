package com.sb24.asanzeman.request.domain.model;

import java.util.List;

/**
 * One request as the branch reviews it: its row, the companions, the collateral the customer chose (4.3), and the
 * inquiries of its latest run (SRS UC-AZS-14).
 */
public record BranchRequestDetails(BranchRequestRow row, List<Companion> companions,
        List<CollateralAllocation> collateral, List<TakenInquiry> inquiries) {

    public BranchRequestDetails {
        companions = List.copyOf(companions);
        collateral = List.copyOf(collateral);
        inquiries = inquiries == null ? List.of() : List.copyOf(inquiries);
    }

    /** A request with no inquiries to show. */
    public BranchRequestDetails(BranchRequestRow row, List<Companion> companions, List<CollateralAllocation> collateral) {
        this(row, companions, collateral, List.of());
    }
}
