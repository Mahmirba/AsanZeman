package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.mock.env.MockEnvironment;

class ConfigFileLocationTest {

    private final ConfigFileLocation location = new ConfigFileLocation();

    private String additionalAfter(MockEnvironment environment) {
        location.postProcessEnvironment(environment, new SpringApplication());
        return environment.getProperty("spring.config.additional-location");
    }

    @Test
    void addsTheRepositoryRootConfigFolderForAStartFromBackend() {
        assertThat(additionalAfter(new MockEnvironment())).isEqualTo("optional:file:../config/");
        assertThat(additionalAfter(new MockEnvironment().withProperty("spring.config.additional-location", " ")))
                .isEqualTo("optional:file:../config/");
    }

    @Test
    void aFileTheStartAddsComesLastSoItWins() {
        assertThat(additionalAfter(new MockEnvironment()
                .withProperty("spring.config.additional-location", "file:../deploy/application.local.properties")))
                .isEqualTo("optional:file:../config/,file:../deploy/application.local.properties");
    }

    @Test
    void aLocationTheStartNamesIsLeftAlone() {
        assertThat(additionalAfter(new MockEnvironment()
                .withProperty("spring.config.location", "file:/opt/asanzeman/config/application.properties"))).isNull();
    }

    @Test
    void theEnvironmentVariableNamesTheFileAndNoOtherPlaceIsRead() {
        var environment = new MockEnvironment()
                .withProperty("ASANZEMAN_CONFIG", "/etc/asanzeman/application.properties")
                .withProperty("spring.config.additional-location", "file:../deploy/application.local.properties");
        location.postProcessEnvironment(environment, new SpringApplication());

        assertThat(environment.getProperty("spring.config.location"))
                .isEqualTo("file:/etc/asanzeman/application.properties");
    }

    @Test
    void severalFilesAreKeptInOrderAndAPrefixOrAWindowsPathIsUnderstood() {
        assertThat(ConfigFileLocation.locations(" /a.properties , ,classpath:b.properties,optional:file:c.properties"))
                .isEqualTo("file:/a.properties,classpath:b.properties,optional:file:c.properties");
        assertThat(ConfigFileLocation.locations("C:\\azs\\application.properties,D:/azs/local.properties"))
                .isEqualTo("file:C:\\azs\\application.properties,file:D:/azs/local.properties");
    }

    @Test
    void aBlankVariableIsIgnored() {
        assertThat(additionalAfter(new MockEnvironment().withProperty("ASANZEMAN_CONFIG", " ")))
                .isEqualTo("optional:file:../config/");
    }

    @Test
    void aLocationTheStartNamesWinsOverTheVariable() {
        var environment = new MockEnvironment()
                .withProperty("ASANZEMAN_CONFIG", "/etc/asanzeman/application.properties")
                .withProperty("spring.config.location", "file:/x.properties");
        location.postProcessEnvironment(environment, new SpringApplication());

        assertThat(environment.getProperty("spring.config.location")).isEqualTo("file:/x.properties");
    }

    @Test
    void runsBeforeSpringReadsTheConfigFiles() {
        assertThat(location.getOrder()).isEqualTo(Ordered.HIGHEST_PRECEDENCE);
    }
}
