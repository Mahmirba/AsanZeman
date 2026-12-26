package com.sb24.asanzeman.auth.infrastructure.security;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;

/**
 * Picks the PEM text of one JWT key (D13, D76): from {@code azs.security.jwt.<name>-location} when it is set, else from
 * {@code azs.security.jwt.<name>-pem}. A location is a Spring resource: {@code file:/etc/...} or, for the public key
 * only, {@code classpath:...}. The private key may never come from the classpath, so it never travels inside the jar.
 */
public final class JwtKeyText {

    private JwtKeyText() {
    }

    public static String privateKey(String pem, Resource location) {
        if (location instanceof ClassPathResource) {
            throw new IllegalStateException("azs.security.jwt.private-key-location must be a file: location, never "
                    + "classpath: (the private key must not be inside the jar)");
        }
        return text("private-key", pem, location);
    }

    public static String publicKey(String pem, Resource location) {
        return text("public-key", pem, location);
    }

    private static String text(String name, String pem, Resource location) {
        if (location == null) {
            return pem;
        }
        String property = "azs.security.jwt." + name + "-location";
        if (!location.exists()) {
            throw new IllegalStateException(property + " does not exist: " + location.getDescription());
        }
        try {
            return location.getContentAsString(StandardCharsets.US_ASCII);
        } catch (IOException e) {
            throw new UncheckedIOException(property + " cannot be read: " + location.getDescription(), e);
        }
    }
}
