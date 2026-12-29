package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

class ConfigFileCheckTest {

    private final ConfigFileCheck check = new ConfigFileCheck();

    @Test
    void passesWhenTheConfigurationFileWasRead() {
        var environment = new MockEnvironment().withProperty("azs.api.part", "ALL");

        assertThatCode(() -> check.postProcessEnvironment(environment, new SpringApplication())).doesNotThrowAnyException();
    }

    @Test
    void stopsTheStartNamingTheEnvironmentVariable() {
        assertThatThrownBy(() -> check.postProcessEnvironment(new MockEnvironment(), new SpringApplication()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("No application.properties was found")
                .hasMessageContaining("ASANZEMAN_CONFIG=/etc/asanzeman/application.properties")
                .hasMessageContaining("config/application.properties");
        assertThatThrownBy(() -> ConfigFileCheck.verify(" ")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void theBuiltInDefaultsDoNotSetTheMarker() {
        // otherwise a start without the external file would not be noticed
        assertThat(ConfigDefaults.load(new ClassPathResource(ConfigDefaults.FILE))
                .containsProperty(ConfigFileCheck.MARKER)).isFalse();
    }

    @Test
    void runsAfterSpringHasReadTheConfigFiles() {
        assertThat(check.getOrder()).isEqualTo(Ordered.LOWEST_PRECEDENCE);
    }

    @Test
    void theFileIsBesideTheSourceNotInsideTheJar() {
        // D77, D78: Surefire runs in backend/, and the file is at the repository root
        assertThat(Path.of("../config/application.properties")).exists();
        assertThat(Files.exists(Path.of("src/main/resources/application.properties"))).isFalse();
        assertThat(getClass().getResource("/application.properties")).isNull();
    }
}
