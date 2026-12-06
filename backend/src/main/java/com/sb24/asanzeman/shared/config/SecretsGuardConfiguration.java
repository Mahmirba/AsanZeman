package com.sb24.asanzeman.shared.config;

import com.sb24.asanzeman.shared.web.ApiPart;
import java.util.HashMap;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.EnumerablePropertySource;

/**
 * Runs {@link SecretsGuard} against every {@code azs.*} and {@code spring.datasource.*} property at startup, for the
 * part this server serves (D60). An {@code azs.api.part} still left as {@code CHANGE_ME} is reported with the other
 * unset values, and the whole configuration is checked.
 */
@Configuration(proxyBeanMethods = false)
public class SecretsGuardConfiguration {

    @Bean
    SecretsGuardRunner secretsGuardRunner(ConfigurableEnvironment environment) {
        Map<String, String> candidates = new HashMap<>();
        for (var source : environment.getPropertySources()) {
            if (source instanceof EnumerablePropertySource<?> enumerable) {
                for (String name : enumerable.getPropertyNames()) {
                    if (name.startsWith("azs.") || name.startsWith("spring.datasource.")) {
                        candidates.putIfAbsent(name, environment.getProperty(name));
                    }
                }
            }
        }
        SecretsGuard.verify(candidates, part(environment.getProperty(ApiPart.PROPERTY)));
        return new SecretsGuardRunner();
    }

    /** The part to check for; a placeholder means "not set yet", so everything is checked and the key is named. */
    static ApiPart part(String value) {
        return value != null && value.trim().equalsIgnoreCase(SecretsGuard.PLACEHOLDER) ? ApiPart.ALL : ApiPart.of(value);
    }

    /** Marker bean: its existence proves the guard ran. */
    public static final class SecretsGuardRunner {
    }
}
