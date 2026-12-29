package com.sb24.asanzeman.shared.config;

import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Where {@code application.properties} is read from. It runs before Spring reads the config files.
 * <ul>
 *   <li>D84: the environment variable {@code ASANZEMAN_CONFIG} names the file (a server, Tomcat, the IDE), e.g.
 *       {@code /etc/asanzeman/application.properties}; several files, comma separated, are read in order and the last
 *       one wins. It becomes {@code spring.config.location}, so no other place is looked in.</li>
 *   <li>Without it (D78): {@code config/} at the root of the repository. Spring already looks in {@code ./config/} (a
 *       start from the repository root); this adds {@code ../config/} for a start from {@code backend/} (mvnw,
 *       Surefire, an IDE). An {@code spring.config.additional-location} the start names comes after it and wins.</li>
 *   <li>A {@code spring.config.location} the start names itself is left alone.</li>
 * </ul>
 */
public class ConfigFileLocation implements EnvironmentPostProcessor, Ordered {

    static final String VARIABLE = "ASANZEMAN_CONFIG";
    static final String ADDITIONAL = "spring.config.additional-location";
    static final String LOCATION = "spring.config.location";
    static final String PARENT_CONFIG = "optional:file:../config/";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        if (environment.containsProperty(LOCATION)) {
            return;
        }
        String variable = environment.getProperty(VARIABLE);
        if (variable != null && !variable.isBlank()) {
            add(environment, LOCATION, locations(variable));
            return;
        }
        String named = environment.getProperty(ADDITIONAL);
        add(environment, ADDITIONAL, named == null || named.isBlank() ? PARENT_CONFIG : PARENT_CONFIG + "," + named);
    }

    /** {@code /a.properties, classpath:b.properties} becomes {@code file:/a.properties,classpath:b.properties}. */
    static String locations(String variable) {
        return Arrays.stream(variable.split(","))
                .map(String::trim)
                .filter(path -> !path.isEmpty())
                .map(path -> path.contains(":") && !path.matches("^[A-Za-z]:[\\\\/].*") ? path : "file:" + path)
                .collect(Collectors.joining(","));
    }

    private static void add(ConfigurableEnvironment environment, String key, String value) {
        environment.getPropertySources().addFirst(new MapPropertySource("azsConfigFileLocation", Map.of(key, value)));
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }
}
