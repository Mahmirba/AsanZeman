package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sb24.asanzeman.shared.web.ApiPart;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class SecretsGuardTest {

    @Test
    @DisplayName("lists every key still set to CHANGE_ME, sorted, ignoring case and whitespace")
    void listsUnsetSecrets() {
        Map<String, String> props = new HashMap<>();
        props.put("azs.yaghut.technical-user.password", "CHANGE_ME");
        props.put("azs.gateway.client-secret", " change_me ");
        props.put("azs.notifier.user", "azs-user");
        props.put("azs.otp.validity", null);

        assertThat(SecretsGuard.unsetSecrets(props))
                .containsExactly("azs.gateway.client-secret",
                        "azs.yaghut.technical-user.password");
    }

    @Test
    @DisplayName("verify passes when nothing is CHANGE_ME")
    void verifyPassesWhenAllSet() {
        SecretsGuard.verify(Map.of("azs.notifier.pass", "s3cret"));
    }

    @Test
    @DisplayName("verify fails naming every unset key")
    void verifyFailsNamingKeys() {
        assertThatThrownBy(() -> SecretsGuard.verify(Map.of(
                "spring.datasource.password", "CHANGE_ME",
                "azs.notifier.pass", "CHANGE_ME")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.notifier.pass")
                .hasMessageContaining("spring.datasource.password");
    }

    /** One placeholder secret of each kind: bank-only, public-only and shared by both parts. */
    private static Map<String, String> oneOfEach() {
        return Map.of(
                "azs.aaa.password", "CHANGE_ME",
                "azs.arcaptcha.bank.secret-key", "CHANGE_ME",
                "azs.yaghut.technical-user.password", "CHANGE_ME",
                "azs.arcaptcha.customer.secret-key", "CHANGE_ME",
                "azs.inquiry.shahkar.fields.user-name", "CHANGE_ME",
                "azs.notifier.pass", "CHANGE_ME");
    }

    @Test
    @DisplayName("D60: a public server is not asked for the bank's secrets, but for Yaghut's technical account (D72)")
    void publicSkipsBankSecrets() {
        assertThat(SecretsGuard.unsetSecrets(oneOfEach(), ApiPart.PUBLIC)).containsExactly(
                "azs.arcaptcha.customer.secret-key",
                "azs.inquiry.shahkar.fields.user-name",
                "azs.notifier.pass",
                "azs.yaghut.technical-user.password");
    }

    @Test
    @DisplayName("D60: a bank server is not asked for the agency, customer and inquiry secrets")
    void bankSkipsPublicSecrets() {
        assertThat(SecretsGuard.unsetSecrets(oneOfEach(), ApiPart.BANK)).containsExactly(
                "azs.aaa.password",
                "azs.arcaptcha.bank.secret-key",
                "azs.notifier.pass",
                "azs.yaghut.technical-user.password");
    }

    @Test
    @DisplayName("D60: ALL, and the part-less overloads, check every secret")
    void allChecksEverything() {
        assertThat(SecretsGuard.unsetSecrets(oneOfEach(), ApiPart.ALL)).hasSize(6);
        assertThat(SecretsGuard.unsetSecrets(oneOfEach())).hasSize(6);
    }

    @Test
    @DisplayName("D60: a server still fails for a secret of its own part, and passes with only the other part's unset")
    void verifyByPart() {
        assertThatThrownBy(() -> SecretsGuard.verify(Map.of("azs.arcaptcha.agency.secret-key", "CHANGE_ME"), ApiPart.PUBLIC))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.arcaptcha.agency.secret-key");
        SecretsGuard.verify(Map.of("azs.arcaptcha.agency.secret-key", "CHANGE_ME"), ApiPart.BANK);
    }

    @Test
    @DisplayName("D60: the guard's part is ALL while azs.api.part is still CHANGE_ME, so the key is reported with the rest")
    void placeholderPartChecksEverything() {
        assertThat(SecretsGuardConfiguration.part(" change_me ")).isEqualTo(ApiPart.ALL);
        assertThat(SecretsGuardConfiguration.part("public")).isEqualTo(ApiPart.PUBLIC);
        assertThat(SecretsGuardConfiguration.part(null)).isEqualTo(ApiPart.ALL);
    }

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(SecretsGuardConfiguration.class)
            .withPropertyValues("azs.aaa.password=CHANGE_ME", "azs.inquiry.sepad.path=CHANGE_ME");

    @Test
    @DisplayName("D60: at startup, each part refuses only for its own unset secrets")
    void startupByPart() {
        runner.withPropertyValues("azs.api.part=PUBLIC").run(context -> assertThat(context).hasFailed()
                .getFailure().rootCause().hasMessageContaining("azs.inquiry.sepad.path")
                .hasMessageNotContaining("azs.aaa.password"));
        runner.withPropertyValues("azs.api.part=BANK").run(context -> assertThat(context).hasFailed()
                .getFailure().rootCause().hasMessageContaining("azs.aaa.password")
                .hasMessageNotContaining("azs.inquiry.sepad.path"));
        runner.withPropertyValues("azs.api.part=CHANGE_ME").run(context -> assertThat(context).hasFailed()
                .getFailure().rootCause().hasMessageContaining("azs.api.part")
                .hasMessageContaining("azs.aaa.password")
                .hasMessageContaining("azs.inquiry.sepad.path"));
        new ApplicationContextRunner().withUserConfiguration(SecretsGuardConfiguration.class)
                .withPropertyValues("azs.api.part=PUBLIC", "azs.aaa.password=CHANGE_ME")
                .run(context -> assertThat(context).hasSingleBean(SecretsGuardConfiguration.SecretsGuardRunner.class));
    }
}
