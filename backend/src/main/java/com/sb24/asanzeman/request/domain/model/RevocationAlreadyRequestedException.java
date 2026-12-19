package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/** The revocation of this guarantee is already with the branch, so a second one is refused (4.2, D73): 409. */
public class RevocationAlreadyRequestedException extends DomainException {

    public static final String CODE = "request.revocation-duplicate";

    public RevocationAlreadyRequestedException() {
        super(CODE, Kind.CONFLICT);
    }
}
