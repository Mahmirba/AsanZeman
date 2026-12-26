package com.sb24.asanzeman.auth.infrastructure.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.core.io.Resource;

/**
 * {@code azs.security.jwt.*} (D5, D13, D36, D76). The key pair is PEM text: a PKCS#8 private key and an X.509 public
 * key, given inline ({@code *-pem}) or as a file ({@code *-location}, which wins when set). The private key is a
 * secret: {@code CHANGE_ME} in git, and its location is a {@code file:} on the server, never {@code classpath:}.
 */
@ConfigurationProperties("azs.security.jwt")
public record JwtProperties(
        String issuer,
        String privateKeyPem,
        String publicKeyPem,
        Resource privateKeyLocation,
        Resource publicKeyLocation,
        Duration accessTokenTtl,
        Duration refreshTokenTtl,
        Duration customerSessionTtl) {
}
