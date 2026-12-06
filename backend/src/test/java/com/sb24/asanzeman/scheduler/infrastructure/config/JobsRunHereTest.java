package com.sb24.asanzeman.scheduler.infrastructure.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class JobsRunHereTest {

    private static boolean runs(String part, String enabled) {
        var environment = new MockEnvironment();
        if (part != null) environment.setProperty("azs.api.part", part);
        if (enabled != null) environment.setProperty(JobsRunHere.ENABLED, enabled);
        return JobsRunHere.runsJobs(environment);
    }

    @Test
    @DisplayName("D60: jobs run on the bank part and in ALL (the default), not on the public part")
    void byPart() {
        assertThat(runs("BANK", null)).isTrue();
        assertThat(runs("ALL", null)).isTrue();
        assertThat(runs(null, null)).isTrue();
        assertThat(runs("PUBLIC", null)).isFalse();
    }

    @Test
    @DisplayName("azs.scheduler.enabled=false still turns every job off, in any part")
    void switchedOff() {
        assertThat(runs("BANK", "false")).isFalse();
        assertThat(runs("ALL", "false")).isFalse();
        assertThat(runs("BANK", "true")).isTrue();
    }

    @Test
    @DisplayName("a misspelt part stops the start, as for the controllers")
    void misspeltPart() {
        assertThatThrownBy(() -> runs("BANKK", null)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.api.part");
    }
}
