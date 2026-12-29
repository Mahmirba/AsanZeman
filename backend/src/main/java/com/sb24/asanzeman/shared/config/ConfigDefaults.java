package com.sb24.asanzeman.shared.config;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.core.io.support.ResourcePropertySource;

/**
 * D84: the settings that are the same in every environment are inside the jar, in
 * {@code asanzeman-defaults.properties}, at the lowest priority: any key in {@code application.properties} (outside the
 * jar), a system property or an environment variable overrides them. The external file therefore holds only what
 * differs per server: the part, addresses, the database and the secrets. Runs after Spring has read the config files.
 */
public class ConfigDefaults implements EnvironmentPostProcessor, Ordered {

    static final String NAME = "azsDefaults";
    static final String FILE = "asanzeman-defaults.properties";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        environment.getPropertySources().addLast(load(new ClassPathResource(FILE)));
    }

    static ResourcePropertySource load(Resource resource) {
        try {
            return new ResourcePropertySource(NAME, new EncodedResource(resource, StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException("The built-in defaults " + FILE + " could not be read (D84)", e);
        }
    }

    @Override
    public int getOrder() {
        // after Spring has read the config files (which it also adds last), so they come before the defaults
        return Ordered.LOWEST_PRECEDENCE - 1;
    }
}
