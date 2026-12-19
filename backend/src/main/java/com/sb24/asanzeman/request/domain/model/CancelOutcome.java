package com.sb24.asanzeman.request.domain.model;

/** What the agency's one action did (4.2, D11, D73): a withdrawal or a revocation. */
public enum CancelOutcome {
    /** Before «اقدام»: the request was cancelled at once (لغو). */
    CANCELLED,
    /** An issued guarantee: its revocation went to the branch, «در انتظار بررسی درخواست ابطال ضمانت‌نامه» (D73). */
    REVOCATION_REQUESTED
}
