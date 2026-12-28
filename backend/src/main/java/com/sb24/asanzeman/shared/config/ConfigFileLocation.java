package com.sb24.asanzeman.shared.config;

import java.util.Map;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * D78: {@code application.properties} is in {@code config/} at the root of the repository, beside {@code backend/}.
 * Spring already looks in {@code ./config/} (a start from the repository root, or a server's copy beside the jar); this
 * adds {@code ../config/} for a start from {@code backend/} (mvnw, Surefire, an IDE). An
 * {@code spring.config.additional-location} the start names comes after it, so that file still wins. It runs before
 * Spring reads the config files, and does nothing when the start names {@code spring.config.location}, which replaces
 * every default place.
 */
public class ConfigFileLocation implements EnvironmentPostProcessor, Ordered {

    static final String ADDITIONAL = "spring.config.additional-location";
    static final String LOCATION = "spring.config.location";
    static final String PARENT_CONFIG = "optional:file:../config/";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        if (environment.containsProperty(LOCATION)) {
            return;
        }
        String named = environment.getProperty(ADDITIONAL);
        String value = named == null || named.isBlank() ? PARENT_CONFIG : PARENT_CONFIG + "," + named;
        environment.getPropertySources().addFirst(new MapPropertySource("azsConfigFileLocation", Map.of(ADDITIONAL, value)));
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }
}
