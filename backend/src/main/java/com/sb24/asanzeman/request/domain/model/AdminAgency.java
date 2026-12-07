package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * An agency as the admin sees it, with the admin who entered it and when (SRS UC-AZS-7). {@code createdBy} and
 * {@code createdAt} are {@code null} when they are not known.
 */
public record AdminAgency(UUID id, AgencyData data, String createdBy, Instant createdAt) {

    public AdminAgency(UUID id, AgencyData data) {
        this(id, data, null, null);
    }
}
