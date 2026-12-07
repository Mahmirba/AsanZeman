package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;

/**
 * One inquiry of the request's latest run, as the bank's details list them («استعلامات اخذ شده», SRS UC-AZS-14): the
 * inquiry (its stage), its result, and when it was taken. The inquiry module owns the codes; they are kept as text here.
 *
 * @param inquiry the inquiry's code, such as {@code SABT_AHVAL}
 * @param result  {@code PASSED}, {@code NEGATIVE}, {@code FAILED} or {@code SKIPPED}
 * @param takenAt when the run that took it ended
 */
public record TakenInquiry(String inquiry, String result, Instant takenAt) {
}
