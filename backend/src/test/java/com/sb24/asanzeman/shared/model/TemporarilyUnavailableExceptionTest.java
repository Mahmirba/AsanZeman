package com.sb24.asanzeman.shared.model;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** D80: the message, which only the logs show, names the service and the cause; the code stays the same. */
class TemporarilyUnavailableExceptionTest {

    @Test
    void theMessageNamesTheServiceAndTheCause() {
        var ex = new TemporarilyUnavailableException("Yaghut", new IllegalStateException("POST x answered HTTP 502"));

        assertThat(ex).hasMessage("Yaghut is temporarily unavailable: POST x answered HTTP 502");
        assertThat(ex.code()).isEqualTo(TemporarilyUnavailableException.CODE);
        assertThat(ex.service()).isEqualTo("Yaghut");
    }

    @Test
    void withoutAUsefulCauseOnlyTheServiceIsNamed() {
        assertThat(new TemporarilyUnavailableException("Shahkar", null))
                .hasMessage("Shahkar is temporarily unavailable");
        assertThat(new TemporarilyUnavailableException("Shahkar", new RuntimeException()))
                .hasMessage("Shahkar is temporarily unavailable");
        assertThat(new TemporarilyUnavailableException("Shahkar", new RuntimeException("  ")))
                .hasMessage("Shahkar is temporarily unavailable");
    }
}
