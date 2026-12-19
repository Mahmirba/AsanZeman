package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;

/**
 * What happened to a request after the agency registered it, as the tracking list and the report show it (SRS
 * UC-AZS-13, UC-AZS-14). Every field is {@code null} until it happened.
 *
 * @param submittedAt      the customer completed the request and sent it to the branch
 * @param rejectedAt       the branch rejected it
 * @param issuedAt         the branch recorded the guarantee number
 * @param revokedAt        the branch confirmed the revocation
 * @param revocationAt     the agency asked for the revocation (D73), the latest time if it asked more than once
 * @param rejectionReason  the reason the branch picked: for the request when it is rejected, otherwise for its revocation
 * @param rejectionComment the branch's comment on that rejection
 * @param lastInquiry      where the latest inquiry run ended
 */
public record RequestMilestones(Instant submittedAt, Instant rejectedAt, Instant issuedAt, Instant revokedAt,
        Instant revocationAt, String rejectionReason, String rejectionComment, LastInquiry lastInquiry) {

    /** Nothing has happened yet. */
    public static final RequestMilestones NONE = new RequestMilestones(null, null, null, null, null, null, null, null);
}
