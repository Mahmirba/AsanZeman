package com.sb24.asanzeman.request.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AgencyRequestDetailsTest {

    private static final RequestDetails DETAILS = new RequestDetails(new RequestSummary(UUID.randomUUID(), "1",
            RequestStatus.PENDING_BRANCH_REVIEW, "1000000011", "555", "Ali", 1, "0123", "Main",
            LocalDate.of(2027, 1, 20), Instant.now(), "Sky", "09121234567"), List.of());

    @Test
    void keepsItsOwnReadOnlyCopyOfTheInquiries() {
        var taken = new ArrayList<>(List.of(new TakenInquiry("SABT_AHVAL", "PASSED", Instant.now())));

        var details = new AgencyRequestDetails(DETAILS, taken);
        taken.clear();

        assertThat(details.details()).isSameAs(DETAILS);
        assertThat(details.inquiries()).hasSize(1);
        assertThatThrownBy(() -> details.inquiries().clear()).isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    void noInquiriesBeforeTheFirstRun() {
        assertThat(new AgencyRequestDetails(DETAILS, List.of()).inquiries()).isEmpty();
    }
}
