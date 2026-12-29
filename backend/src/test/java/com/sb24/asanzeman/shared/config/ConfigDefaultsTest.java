package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.UncheckedIOException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.mock.env.MockEnvironment;

class ConfigDefaultsTest {

    private final ConfigDefaults defaults = new ConfigDefaults();

    @Test
    void theDefaultsAreReadAndTheConfigurationFileWins() {
        var environment = new MockEnvironment();
        environment.getPropertySources().addLast(new MapPropertySource("file", Map.of("azs.otp.validity", "60s")));
        defaults.postProcessEnvironment(environment, new SpringApplication());

        assertThat(environment.getProperty("azs.otp.validity")).isEqualTo("60s");
        assertThat(environment.getProperty("azs.otp.max-wrong-attempts")).isEqualTo("3");
        assertThat(environment.getPropertySources().stream().reduce((a, b) -> b).orElseThrow().getName())
                .isEqualTo(ConfigDefaults.NAME);
    }

    @Test
    void persianTextIsReadAsUtf8() {
        var environment = new MockEnvironment();
        defaults.postProcessEnvironment(environment, new SpringApplication());

        assertThat(environment.getProperty("azs.notifier.otp-args")).isEqualTo("آسان ضمان");
    }

    @Test
    void noSecretOrServerAddressIsBuiltIn() {
        var source = ConfigDefaults.load(new ClassPathResource(ConfigDefaults.FILE));

        assertThat(source.getPropertyNames()).noneMatch(name -> name.startsWith("spring.datasource.url")
                || name.endsWith("password") || name.endsWith("pass") || name.endsWith("secret")
                || name.equals("azs.db.schema"));
        assertThat(source.getPropertyNames()).noneMatch(name -> name.endsWith("url") || name.endsWith(".path"));
        assertThat(source.getSource().values()).noneMatch("CHANGE_ME"::equals);
    }

    @Test
    void inTheConfigFileTheGatewayAddressIsSetOnceForTheTokenTheInquiriesAndPersonnelInfo() {
        var environment = new MockEnvironment();
        environment.getPropertySources().addLast(
                ConfigDefaults.load(new FileSystemResource("../config/application.properties")));
        environment.setProperty("azs.gateway.base-url", "https://gw");

        assertThat(environment.getProperty("azs.gateway.token-url"))
                .isEqualTo("https://gw/ApiContainer.sso.RCL1/connect/token");
        assertThat(environment.getProperty("azs.inquiry.base-url")).isEqualTo("https://gw");
        assertThat(environment.getProperty("azs.personnel-info.url")).startsWith("https://gw/ApiContainer.");
        assertThat(environment.getProperty("azs.inquiry.samat.path")).startsWith("/ApiContainer.");
    }

    @Test
    void aMissingFileStopsTheStart() {
        assertThatThrownBy(() -> ConfigDefaults.load(new ClassPathResource("no-such-file.properties")))
                .isInstanceOf(UncheckedIOException.class)
                .hasMessageContaining("D84");
    }

    @Test
    void runsAfterSpringHasReadTheConfigFilesAndBeforeTheCheck() {
        assertThat(defaults.getOrder()).isGreaterThan(Ordered.HIGHEST_PRECEDENCE + 10)
                .isLessThan(new ConfigFileCheck().getOrder());
    }
}
