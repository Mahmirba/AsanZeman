package com.sb24.asanzeman.request.domain.model;

import java.util.List;

/**
 * One of the customer's own requests as the customer panel shows it: the details, and the collateral the customer
 * chose (4.3), empty until they choose it.
 */
public record CustomerRequestDetails(RequestDetails details, List<CollateralAllocation> collateral) {

    public CustomerRequestDetails {
        collateral = List.copyOf(collateral);
    }
}
