package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;

/**
 * What happened to a request after the agency registered it, as the tracking list and the report show it (SRS
 * UC-AZS-13, UC-AZS-14). Every field is {@code null} until it happened.
 *
 * @param submittedAt      the customer completed the request and sent it to the branch
 * @param rejectedAt       the branch rejected it
 * @param issuedAt         the branch recorded the guarantee number
 * @param revokedAt        the branch confirmed the revocation (on the revocation request and on the revoked one)
 * @param rejectionReason  the reason the branch picked
 * @param rejectionComment the branch's comment on the rejection
 * @param lastInquiry      where the latest inquiry run ended
 */
public record RequestMilestones(Instant submittedAt, Instant rejectedAt, Instant issuedAt, Instant revokedAt,
        String rejectionReason, String rejectionComment, LastInquiry lastInquiry) {

    /** Nothing has happened yet. */
    public static final RequestMilestones NONE = new RequestMilestones(null, null, null, null, null, null, null);
}
