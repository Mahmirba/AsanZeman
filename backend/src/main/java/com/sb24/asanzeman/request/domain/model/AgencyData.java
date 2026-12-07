package com.sb24.asanzeman.request.domain.model;

import java.util.regex.Pattern;

/**
 * An agency: its Yaghut customer number (the login identity, D35), the 4-digit code that goes into every tracking code,
 * its name, whether it may register requests, and its contact number («شماره تماس»), which is Yaghut's {@code mobile}
 * and is also told about revocations when it is a mobile number (D63). An agency defined from Yaghut (D61) also has its
 * national ID and address; they are {@code null} for one defined before. Only the name, customer number and switch are
 * the admin's; the rest comes from Yaghut.
 */
public record AgencyData(String cif, String code, String name, boolean active, String mobile, String nationalId,
        String address) {

    private static final Pattern CODE = Pattern.compile("[0-9]{4}");
    private static final Pattern NATIONAL_ID = Pattern.compile("[0-9]{10,11}");

    public AgencyData {
        cif = cif == null ? "" : cif.trim();
        name = name == null ? "" : name.trim();
        mobile = mobile == null || mobile.isBlank() ? null : mobile.trim();
        if (cif.isEmpty() || cif.length() > 20) {
            throw new InvalidRequestDataException("the customer number of the agency is 1 to 20 characters");
        }
        if (code == null || !CODE.matcher(code).matches()) {
            throw new InvalidRequestDataException("the agency code is 4 digits");
        }
        if (name.isEmpty() || name.length() > 200) {
            throw new InvalidRequestDataException("the agency name is 1 to 200 characters");
        }
        if (mobile != null && mobile.length() > 30) {
            throw new InvalidRequestDataException("the contact number is at most 30 characters");
        }
        if (nationalId != null && !NATIONAL_ID.matcher(nationalId).matches()) {
            throw new InvalidRequestDataException("the national ID is 10 or 11 digits");
        }
    }

    /** An agency without the national ID and address Yaghut gives. */
    public AgencyData(String cif, String code, String name, boolean active, String mobile) {
        this(cif, code, name, active, mobile, null, null);
    }

    /** The agency Yaghut describes, with its contact number, under the code the system gave it. */
    public static AgencyData of(AgencyProfile profile, String code) {
        return new AgencyData(profile.cif(), code, profile.name(), true, profile.mobile(), profile.nationalId(),
                profile.address());
    }
}
