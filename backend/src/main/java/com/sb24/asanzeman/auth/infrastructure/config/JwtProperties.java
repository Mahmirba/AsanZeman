package com.sb24.asanzeman.auth.infrastructure.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code azs.security.jwt.*} (D5, D13, D36). The key pair is not configured: it is read from the jar (D78, see
 * {@link com.sb24.asanzeman.auth.infrastructure.security.JwtKeyText}).
 */
@ConfigurationProperties("azs.security.jwt")
public record JwtProperties(
        String issuer,
        Duration accessTokenTtl,
        Duration refreshTokenTtl,
        Duration customerSessionTtl) {
}
