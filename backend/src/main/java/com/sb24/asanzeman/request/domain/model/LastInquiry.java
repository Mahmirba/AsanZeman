package com.sb24.asanzeman.request.domain.model;

/**
 * How the request's latest inquiry run ended («آخرین وضعیت استعلام», SRS UC-AZS-13, UC-AZS-14): every inquiry passed, a
 * failed one blocked it (the customer may try again), or a negative one rejected it.
 */
public enum LastInquiry {
    PASSED, BLOCKED, REJECTED
}
