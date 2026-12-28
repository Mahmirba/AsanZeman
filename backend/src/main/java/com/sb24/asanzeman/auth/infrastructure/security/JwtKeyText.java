package com.sb24.asanzeman.auth.infrastructure.security;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;

/**
 * The PEM text of the JWT keys (D13, D78). Both files are fixed resources inside the jar, {@code jwt/private-key.pem}
 * (PKCS#8) and {@code jwt/public-key.pem} (X.509), and are not configured.
 */
public final class JwtKeyText {

    public static final String PRIVATE_KEY = "jwt/private-key.pem";
    public static final String PUBLIC_KEY = "jwt/public-key.pem";

    private JwtKeyText() {
    }

    public static String privateKey() {
        return read(new ClassPathResource(PRIVATE_KEY));
    }

    public static String publicKey() {
        return read(new ClassPathResource(PUBLIC_KEY));
    }

    static String read(Resource key) {
        if (!key.exists()) {
            throw new IllegalStateException("the JWT key " + key.getDescription() + " is missing from the jar");
        }
        try {
            return key.getContentAsString(StandardCharsets.US_ASCII);
        } catch (IOException e) {
            throw new UncheckedIOException("the JWT key " + key.getDescription() + " cannot be read", e);
        }
    }
}
