package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * A rejection reason as the admin sees it, active or not, with the admin who entered it and when (SRS UC-AZS-5, 6).
 * {@code createdBy} and {@code createdAt} are {@code null} when they are not known.
 */
public record AdminReason(UUID id, ReasonData data, String createdBy, Instant createdAt) {

    public AdminReason(UUID id, ReasonData data) {
        this(id, data, null, null);
    }
}
