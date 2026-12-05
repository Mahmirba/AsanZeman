package com.sb24.asanzeman.shared.web;

import java.util.Locale;

/**
 * The part of the REST API an instance serves (D59), set with {@code azs.api.part}. The bank panel is intranet-only
 * and the agency and customer panels are reached from the DMZ, so the same jar is deployed twice: once as
 * {@link #BANK}, once as {@link #PUBLIC}. {@link #ALL} serves both, for development and tests.
 */
public enum ApiPart {
    ALL,
    BANK,
    PUBLIC;

    public static final String PROPERTY = "azs.api.part";

    /** Whether an instance of this part serves the controllers of {@code part}. */
    public boolean serves(ApiPart part) {
        return this == ALL || this == part;
    }

    /**
     * Reads the setting; a blank or missing value is {@link #ALL}.
     *
     * @throws IllegalStateException for any other value, so a typo stops the start instead of serving nothing
     */
    public static ApiPart of(String value) {
        if (value == null || value.isBlank()) {
            return ALL;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(PROPERTY + " must be ALL, BANK or PUBLIC, not '" + value + "'", e);
        }
    }
}
