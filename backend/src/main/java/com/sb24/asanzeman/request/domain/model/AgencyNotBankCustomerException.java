package com.sb24.asanzeman.request.domain.model;

import com.sb24.asanzeman.shared.model.DomainException;

/** Yaghut does not know this national ID (SRS UC-AZS-7, alternative flow 4): 400 «این مشتری در بانک تعریف نشده است». */
public class AgencyNotBankCustomerException extends DomainException {

    public static final String CODE = "admin.agency-not-customer";

    public AgencyNotBankCustomerException() {
        super(CODE, Kind.BAD_REQUEST);
    }
}
