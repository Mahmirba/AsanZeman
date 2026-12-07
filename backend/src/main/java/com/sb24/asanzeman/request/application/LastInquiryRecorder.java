package com.sb24.asanzeman.request.application;

import com.sb24.asanzeman.inquiry.domain.model.InquiryVerdict;
import com.sb24.asanzeman.inquiry.domain.port.in.InquiryRunFinished;
import com.sb24.asanzeman.request.domain.model.LastInquiry;
import com.sb24.asanzeman.request.domain.port.out.RequestRepositoryPort;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps «آخرین وضعیت استعلام» (SRS UC-AZS-13, UC-AZS-14) on the request: every run that ends says how. The request module
 * learns it from the event the inquiry module announces (5.1), never by reading that module's tables.
 */
@Service
public class LastInquiryRecorder {

    private final RequestRepositoryPort requests;

    public LastInquiryRecorder(RequestRepositoryPort requests) {
        this.requests = requests;
    }

    @EventListener
    @Transactional
    public void on(InquiryRunFinished event) {
        requests.recordLastInquiry(event.requestId(), outcome(event.decision()));
    }

    static LastInquiry outcome(InquiryVerdict.Decision decision) {
        return switch (decision) {
            case PROCEED -> LastInquiry.PASSED;
            case REJECT -> LastInquiry.REJECTED;
            case BLOCKED -> LastInquiry.BLOCKED;
        };
    }
}
