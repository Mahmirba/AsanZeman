package com.sb24.asanzeman.auth.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/** No agency has registered a request for this national code, so the customer cannot sign in (D72): 403. */
public class CustomerNotRegisteredException extends DomainException {

    public static final String CODE = "auth.customer.not-registered";

    public CustomerNotRegisteredException() {
        super(CODE, Kind.FORBIDDEN);
    }
}
