package com.sb24.asanzeman.request.domain.port.in;

import com.sb24.asanzeman.request.domain.model.AgencyAction;
import java.util.Objects;
import java.util.UUID;

/**
 * The agency's «انصراف» or «ثبت درخواست ابطال» action on one of its requests (4.2, D73, D86).
 *
 * @param action     what the agency confirmed; refused when the status no longer allows it
 * @param agencyName the agency, as the customer's SMS names it
 * @param actor      the person who acted for the agency, as the audit log names them
 */
public record CancelRequestCommand(UUID agencyId, String agencyName, UUID requestId, AgencyAction action,
        String clientIp, String userAgent, String actor) {

    public CancelRequestCommand {
        Objects.requireNonNull(action, "action");
    }

    /** The actor is the agency itself when no person is known. */
    public CancelRequestCommand(UUID agencyId, String agencyName, UUID requestId, AgencyAction action,
            String clientIp, String userAgent) {
        this(agencyId, agencyName, requestId, action, clientIp, userAgent, agencyName);
    }
}
