package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** D80: the "ready" line names the addresses, the Swagger page and the database, and never a password. */
class StartupReportTest {

    private static MockEnvironment env() {
        return new MockEnvironment()
                .withProperty("server.address", "app1")
                .withProperty("local.server.port", "8080")
                .withProperty("local.management.port", "8081")
                .withProperty("spring.datasource.url", "jdbc:oracle:thin:@//db:1521/devenv")
                .withProperty("azs.db.schema", "ASANZEMAN");
    }

    @Test
    void theReadyLineNamesWhatToCheck() {
        String line = new StartupReport(env()).report(Duration.ofMillis(18_003));

        assertThat(line).startsWith("ASAN ZEMAN IS READY in 18.0 s")
                .contains("API http://app1:8080/api")
                .contains("health http://app1:8081/actuator/health")
                .contains("Swagger http://app1:8080/swagger-ui.html")
                .contains("database jdbc:oracle:thin:@//db:1521/devenv schema ASANZEMAN")
                .contains("PID ");
    }

    @Test
    void theSwaggerPartFollowsTheSwitches() {
        assertThat(new StartupReport(env().withProperty("springdoc.api-docs.enabled", "false"))
                .report(Duration.ZERO)).contains("Swagger off");
        assertThat(new StartupReport(env().withProperty("springdoc.swagger-ui.enabled", "false"))
                .report(Duration.ZERO)).contains("Swagger page off, JSON http://app1:8080/v3/api-docs");
    }

    @Test
    void inTomcatTheAddressesCarryTheContextPathAndHealthIsOnTheMainPort() {
        // D83: what ServletContainerSettings leaves in the environment for asanzeman.war
        MockEnvironment tomcat = new MockEnvironment()
                .withProperty("server.address", "app1")
                .withProperty("server.port", "8080")
                .withProperty("management.server.port", "8080")
                .withProperty(ServletContainerSettings.CONTEXT_PATH, "/asanzeman");

        assertThat(new StartupReport(tomcat).report(Duration.ZERO))
                .contains("API http://app1:8080/asanzeman/api")
                .contains("health http://app1:8080/asanzeman/actuator/health")
                .contains("Swagger http://app1:8080/asanzeman/swagger-ui.html");
    }

    @Test
    void aUserOrPasswordInTheJdbcUrlIsHidden() {
        assertThat(StartupReport.jdbcUrl("jdbc:oracle:thin:scott/tiger@//db:1521/x"))
                .isEqualTo("jdbc:oracle:thin:***@//db:1521/x");
        assertThat(StartupReport.jdbcUrl("jdbc:oracle:thin:@//db:1521/x?password=tiger"))
                .isEqualTo("jdbc:oracle:thin:@//db:1521/x?password=***");
        assertThat(StartupReport.jdbcUrl(null)).isEqualTo("?");
    }
}
