package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.mock.env.MockPropertySource;

/** D83: inside Tomcat the actuator moves to the main port, whatever the configuration file says. */
class ServletContainerSettingsTest {

    @Test
    void theActuatorUsesTheMainPortAndTheContextPathIsKept() {
        StandardEnvironment env = new StandardEnvironment();
        env.getPropertySources().addLast(new MockPropertySource()
                .withProperty("server.port", "8080").withProperty("management.server.port", "8081"));
        GenericApplicationContext context = new GenericApplicationContext();
        context.setEnvironment(env);

        ServletContainerSettings.initializer("/asanzeman").initialize(context);

        assertThat(env.getProperty("management.server.port")).isEqualTo("8080");
        assertThat(env.getProperty(ServletContainerSettings.CONTEXT_PATH)).isEqualTo("/asanzeman");
    }

    @Test
    void rootWarHasAnEmptyContextPathAndTheDefaultPort() {
        StandardEnvironment env = new StandardEnvironment();

        ServletContainerSettings.apply(env, null);

        assertThat(env.getProperty("management.server.port")).isEqualTo("8080");
        assertThat(env.getProperty(ServletContainerSettings.CONTEXT_PATH)).isEmpty();
    }
}
