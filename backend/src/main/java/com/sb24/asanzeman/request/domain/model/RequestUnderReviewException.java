package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/**
 * The branch is reviewing the request («در حال بررسی»), so the agency can neither withdraw it nor ask for its
 * revocation until the branch approves or rejects it (D64): 409.
 */
public class RequestUnderReviewException extends DomainException {

    public static final String CODE = "request.under-review";

    public RequestUnderReviewException() {
        super(CODE, Kind.CONFLICT);
    }
}
