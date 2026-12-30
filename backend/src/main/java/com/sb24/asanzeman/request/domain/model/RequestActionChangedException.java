package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/**
 * The status changed after the agency confirmed its action (D86): «انصراف» on a request the branch has issued
 * meanwhile, or «ابطال» on one that is not issued. Nothing is changed. 409.
 */
public class RequestActionChangedException extends DomainException {

    public static final String CODE = "request.action-changed";

    public RequestActionChangedException() {
        super(CODE, Kind.CONFLICT);
    }
}
