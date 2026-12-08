package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/** The guarantee is issued, so it cannot be withdrawn: only a revocation request undoes it (4.2, D64). 409. */
public class RevocationNotAvailableException extends DomainException {

    public static final String CODE = "request.revocation-not-available";

    public RevocationNotAvailableException() {
        super(CODE, Kind.CONFLICT);
    }
}
