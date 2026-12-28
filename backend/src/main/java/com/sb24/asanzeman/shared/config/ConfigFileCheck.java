package com.sb24.asanzeman.shared.config;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;

/**
 * D77: the jar holds no configuration, so a start that found no {@code application.properties} stops at once with a
 * message that says where the file is looked for, instead of failing later on some unresolved placeholder. The file is
 * recognised by {@code spring.application.name}, which it always sets. Runs after Spring has read the config files.
 */
public class ConfigFileCheck implements EnvironmentPostProcessor, Ordered {

    static final String MARKER = "spring.application.name";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        verify(environment.getProperty(MARKER));
    }

    static void verify(String marker) {
        if (marker == null || marker.isBlank()) {
            throw new IllegalStateException("No application.properties was found (D77: it is not inside the jar). "
                    + "It is config/application.properties at the repository root (D78), found from the root or from "
                    + "backend/; else pass "
                    + "--spring.config.location=file:<path>/application.properties");
        }
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
