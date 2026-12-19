package com.sb24.asanzeman.request.domain.model;

import java.util.List;

/**
 * One of the agency's requests as its details dialog shows it (SRS UC-AZS-13, alternative flow 2): the details, and the
 * inquiries of its latest run, read-only; none before the first run, nor while a run is still going.
 */
public record AgencyRequestDetails(RequestDetails details, List<TakenInquiry> inquiries) {

    public AgencyRequestDetails {
        inquiries = List.copyOf(inquiries);
    }
}
