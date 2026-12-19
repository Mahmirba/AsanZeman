package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/** A branch user is working on the request, so the agency can neither withdraw nor revoke it until they finish (D73). 409. */
public class RevocationNotAvailableException extends DomainException {

    public static final String CODE = "request.revocation-not-available";

    public RevocationNotAvailableException() {
        super(CODE, Kind.CONFLICT);
    }
}
