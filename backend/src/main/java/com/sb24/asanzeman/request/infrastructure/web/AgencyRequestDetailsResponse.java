package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.request.domain.model.AgencyRequestDetails;
import java.util.List;
import org.springframework.context.MessageSource;

/**
 * The agency's request with its companions and, read-only, the inquiries of its latest run (SRS UC-AZS-13, alternative
 * flow 2). The inquiries are listed as the branch panel lists them; the panel names the codes.
 */
public record AgencyRequestDetailsResponse(RequestSummaryResponse request,
        List<RequestDetailsResponse.CompanionResponse> companions, List<BranchResponses.Inquiry> inquiries) {

    static AgencyRequestDetailsResponse from(AgencyRequestDetails d, MessageSource messages) {
        RequestDetailsResponse details = RequestDetailsResponse.from(d.details(), messages);
        return new AgencyRequestDetailsResponse(details.request(), details.companions(),
                d.inquiries().stream().map(BranchResponses.Inquiry::from).toList());
    }
}
