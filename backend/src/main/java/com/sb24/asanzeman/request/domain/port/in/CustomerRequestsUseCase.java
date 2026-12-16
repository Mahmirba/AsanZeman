package com.sb24.asanzeman.request.domain.port.in;

import com.sb24.asanzeman.request.domain.model.CustomerRequestDetails;
import com.sb24.asanzeman.request.domain.model.RequestSummary;
import java.util.List;
import java.util.UUID;

/** The customer panel's view of the requests made for the customer who is logged in (Phase 2 exit). */
public interface CustomerRequestsUseCase {

    /** Newest first. */
    List<RequestSummary> list(String nationalCode);

    /**
     * The request with its companions and the collateral the customer chose.
     *
     * @throws com.sb24.asanzeman.request.domain.model.RequestNotFoundException unknown, or another customer's
     */
    CustomerRequestDetails get(String nationalCode, UUID requestId);
}
