package com.sb24.asanzeman.inquiry.domain.model;

import java.util.List;

/**
 * A run with its inquiry results; the results are there once the run has finished. {@code retryInSeconds} is how long
 * the customer still waits before another run after a blocked one: 0 when they may start it now, null when the run did
 * not block (still running, gone stale, passed or rejected).
 */
public record InquiryRunView(InquiryRun run, List<InquiryOutcome> outcomes, Long retryInSeconds) {

    public InquiryRunView {
        outcomes = List.copyOf(outcomes);
    }

    /** A run with no wait to report. */
    public InquiryRunView(InquiryRun run, List<InquiryOutcome> outcomes) {
        this(run, outcomes, null);
    }
}
