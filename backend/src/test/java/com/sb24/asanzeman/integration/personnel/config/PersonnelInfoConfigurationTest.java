package com.sb24.asanzeman.integration.personnel.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.integration.gateway.config.GatewayConfiguration;
import com.sb24.asanzeman.integration.personnel.PersonnelInfoClient;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** The wiring is excluded from the coverage gate, so this proves the client comes up with the gateway interceptor. */
class PersonnelInfoConfigurationTest {

    @Test
    void createsTheClientFromTheProperties() {
        new ApplicationContextRunner().withUserConfiguration(GatewayConfiguration.class,
                        PersonnelInfoConfiguration.class)
                .withBean(MeterRegistry.class, SimpleMeterRegistry::new)
                .withPropertyValues(
                        "azs.gateway.token-url=https://gw.test/connect/token",
                        "azs.gateway.client-id=id",
                        "azs.gateway.client-secret=secret",
                        "azs.gateway.refresh-before-expiry=5m",
                        "azs.gateway.connect-timeout=3s",
                        "azs.gateway.read-timeout=10s",
                        "azs.gateway.token-retries=2",
                        "azs.gateway.retry-backoff=500ms",
                        "azs.gateway.tls.skip-verify=false",
                        "azs.personnel-info.url=https://apigw.test/GetOverallPersonelInfo",
                        "azs.personnel-info.connect-timeout=3s",
                        "azs.personnel-info.read-timeout=10s",
                        "azs.personnel-info.tls.skip-verify=false")
                .run(context -> {
                    assertThat(context).hasSingleBean(PersonnelInfoClient.class);
                    assertThat(context.getBean(MeterRegistry.class).get("azs.tls.skip.verify")
                            .tag("service", "personnel-info").gauge().value()).isEqualTo(0.0);
                });
    }
}
