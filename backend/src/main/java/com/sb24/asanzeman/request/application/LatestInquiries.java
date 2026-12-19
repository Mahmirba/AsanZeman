package com.sb24.asanzeman.request.application;

import com.sb24.asanzeman.inquiry.domain.port.in.InquiryRunUseCase;
import com.sb24.asanzeman.request.domain.model.TakenInquiry;
import java.util.List;
import java.util.UUID;

/** The inquiries of a request's latest run, as the bank and agency details list them («استعلامات اخذ شده»). */
final class LatestInquiries {

    private LatestInquiries() {
    }

    /** None before the first run, nor while a run is still going. */
    static List<TakenInquiry> of(InquiryRunUseCase inquiries, UUID requestId) {
        return inquiries.latest(requestId)
                .map(view -> view.outcomes().stream()
                        .map(o -> new TakenInquiry(o.type().name(), o.result().name(), view.run().finishedAt()))
                        .toList())
                .orElse(List.of());
    }
}
