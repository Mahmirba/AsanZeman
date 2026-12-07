package com.sb24.asanzeman.request.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class RequestMilestonesTest {

    private static final Instant T0 = Instant.parse("2026-11-21T10:00:00Z");

    private static RequestSummary summary(RequestMilestones milestones) {
        return new RequestSummary(UUID.randomUUID(), "1", RequestType.ISSUANCE, RequestStatus.REJECTED, "1000000011",
                null, null, 1L, "0123", null, LocalDate.of(2027, 1, 1), T0, "Sky", null, milestones);
    }

    @Test
    void aSummaryWithoutMilestonesHasNoneRatherThanNull() {
        assertThat(summary(null).milestones()).isEqualTo(RequestMilestones.NONE);
        assertThat(RequestMilestones.NONE).isEqualTo(new RequestMilestones(null, null, null, null, null, null, null));
    }

    @Test
    void aSummaryKeepsItsMilestones() {
        var milestones = new RequestMilestones(T0, null, null, null, "Incomplete", null, LastInquiry.REJECTED);

        assertThat(summary(milestones).milestones()).isSameAs(milestones);
    }
}
