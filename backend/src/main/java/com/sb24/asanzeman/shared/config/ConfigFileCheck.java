package com.sb24.asanzeman.shared.config;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;

/**
 * D77, D84: the jar holds only the built-in defaults, so a start that found no {@code application.properties} stops at
 * once with a message that says where the file is looked for, instead of failing later on some missing setting. The
 * file is recognised by {@code azs.api.part}, which it always sets and the defaults never do. Runs after Spring has
 * read the config files.
 */
public class ConfigFileCheck implements EnvironmentPostProcessor, Ordered {

    static final String MARKER = "azs.api.part";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        verify(environment.getProperty(MARKER));
    }

    static void verify(String marker) {
        if (marker == null || marker.isBlank()) {
            throw new IllegalStateException("No application.properties was found, or it does not set " + MARKER
                    + ". Set the environment variable " + ConfigFileLocation.VARIABLE
                    + " to the file (D84), e.g. " + ConfigFileLocation.VARIABLE
                    + "=/etc/asanzeman/application.properties (in Tomcat: bin/setenv.sh). Without it, "
                    + "config/application.properties at the repository root is read, from the root or from backend/");
        }
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
