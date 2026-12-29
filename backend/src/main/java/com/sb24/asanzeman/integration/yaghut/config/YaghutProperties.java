package com.sb24.asanzeman.integration.yaghut.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code azs.integration.yaghut.*} (D35, D36, D38). The technical account's credentials are secrets (D13).
 * {@code thirdparty-base-url} ({@code …/saman}) takes the third-party login of the technical account and the business
 * calls; {@code mobilet-base-url} ({@code …/samanIB}) the mobilet login of agencies (D82). Customers never log in at
 * Yaghut: they use an SMS code.
 */
@ConfigurationProperties("azs.integration.yaghut")
public record YaghutProperties(
        String thirdpartyBaseUrl,
        String mobiletBaseUrl,
        TechnicalUser technicalUser,
        Duration connectTimeout,
        Duration readTimeout,
        Tls tls) {

    public record TechnicalUser(String username, String password) {
    }

    public record Tls(boolean skipVerify) {
    }
}
