package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.request.domain.model.CustomerRequestDetails;
import java.util.List;
import org.springframework.context.MessageSource;

/** The customer's own request: what the agency sees of it, and the collateral the customer chose (4.3). */
public record CustomerRequestDetailsResponse(RequestSummaryResponse request,
        List<RequestDetailsResponse.CompanionResponse> companions, List<CollateralResponses.Allocation> collateral) {

    static CustomerRequestDetailsResponse from(CustomerRequestDetails d, MessageSource messages) {
        RequestDetailsResponse details = RequestDetailsResponse.from(d.details(), messages);
        return new CustomerRequestDetailsResponse(details.request(), details.companions(),
                d.collateral().stream().map(CollateralResponses.Allocation::from).toList());
    }
}
