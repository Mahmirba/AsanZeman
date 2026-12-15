package com.sb24.asanzeman.shared.config;

import com.sb24.asanzeman.shared.web.ApiPart;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * D13: the configuration file in git carries {@code CHANGE_ME} for every secret. A server whose
 * copy still holds that value must not start. Pure Java so it is unit-testable; the Spring hook
 * is {@link SecretsGuardConfiguration}.
 *
 * <p>D60: a server is checked only for the secrets of the part it serves. The settings of the other part may stay
 * {@code CHANGE_ME}, so a public (DMZ) server need not hold the bank's AAA account or the bank ARcaptcha keys, and a
 * bank server need not hold the inquiry settings. Yaghut's technical account is needed by both parts (D72: the public
 * part reads the customer's deposits with it). {@link ApiPart#ALL} checks everything.
 */
public final class SecretsGuard {

    public static final String PLACEHOLDER = "CHANGE_ME";

    /** Used only by the bank part: bank login (AAA, personnelInfo, ARcaptcha). */
    static final List<String> BANK_ONLY = List.of(
            "azs.integration.aaa.",
            "azs.integration.personnel-info.",
            "azs.integration.arcaptcha.bank.");

    /** Used only by the public part: agency and customer logins, and the inquiries the customer runs. */
    static final List<String> PUBLIC_ONLY = List.of(
            "azs.integration.arcaptcha.agency.",
            "azs.integration.arcaptcha.customer.",
            "azs.integration.inquiry.");

    private SecretsGuard() {
    }

    /** Returns the keys (sorted) whose value is still the placeholder; empty when all are set. */
    public static List<String> unsetSecrets(Map<String, String> properties) {
        return unsetSecrets(properties, ApiPart.ALL);
    }

    /** As {@link #unsetSecrets(Map)}, leaving out the keys only the other part uses. */
    public static List<String> unsetSecrets(Map<String, String> properties, ApiPart part) {
        var unset = new TreeMap<String, String>();
        properties.forEach((key, value) -> {
            if (value != null && value.trim().equalsIgnoreCase(PLACEHOLDER) && neededBy(part, key)) {
                unset.put(key, value);
            }
        });
        return List.copyOf(unset.keySet());
    }

    /** @throws IllegalStateException naming every unset secret, so ops can fix them in one go. */
    public static void verify(Map<String, String> properties) {
        verify(properties, ApiPart.ALL);
    }

    /** @throws IllegalStateException naming every unset secret this part needs. */
    public static void verify(Map<String, String> properties, ApiPart part) {
        var unset = unsetSecrets(properties, part);
        if (!unset.isEmpty()) {
            throw new IllegalStateException(
                    "Refusing to start: these configuration values are still " + PLACEHOLDER + ": "
                            + String.join(", ", unset));
        }
    }

    /** Whether a server of {@code part} uses the setting {@code key}. */
    static boolean neededBy(ApiPart part, String key) {
        return switch (part) {
            case ALL -> true;
            case BANK -> PUBLIC_ONLY.stream().noneMatch(key::startsWith);
            case PUBLIC -> BANK_ONLY.stream().noneMatch(key::startsWith);
        };
    }
}
