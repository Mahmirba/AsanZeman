package com.sb24.asanzeman.integration.arcaptcha.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.integration.arcaptcha.ArcaptchaClient;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.assertj.core.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** The wiring is excluded from the coverage gate, so this proves the bean comes up from the properties. */
class ArcaptchaConfigurationTest {

    @Test
    void switchingTheCaptchaOffNeedsTheLocalMockFlagToo() {
        var base = new ApplicationContextRunner().withUserConfiguration(ArcaptchaConfiguration.class)
                .withBean(MeterRegistry.class, SimpleMeterRegistry::new)
                .withPropertyValues("azs.arcaptcha.verify-url=https://captcha.test/verify",
                        "azs.arcaptcha.verify-enabled=false",
                        "azs.arcaptcha.bank.site-key=bs", "azs.arcaptcha.bank.secret-key=bk",
                        "azs.arcaptcha.agency.site-key=as", "azs.arcaptcha.agency.secret-key=ak",
                        "azs.arcaptcha.customer.site-key=cs", "azs.arcaptcha.customer.secret-key=ck",
                        "azs.arcaptcha.connect-timeout=2s", "azs.arcaptcha.read-timeout=5s",
                        "azs.arcaptcha.tls.skip-verify=false");

        base.run(context -> Assertions.assertThat(context.getStartupFailure())
                .hasRootCauseInstanceOf(IllegalStateException.class).rootCause().hasMessageContaining("allow-disabled"));
        base.withPropertyValues("azs.arcaptcha.allow-disabled=true")
                .run(context -> Assertions.assertThat(context).hasNotFailed());
    }

    @Test
    void createsTheClientAndBindsTheKeysOfEachPanel() {
        new ApplicationContextRunner().withUserConfiguration(ArcaptchaConfiguration.class)
                .withBean(MeterRegistry.class, SimpleMeterRegistry::new)
                .withPropertyValues(
                        "azs.arcaptcha.verify-url=https://captcha.test/verify",
                        "azs.arcaptcha.verify-enabled=true",
                        "azs.arcaptcha.bank.site-key=bs",
                        "azs.arcaptcha.bank.secret-key=bk",
                        "azs.arcaptcha.agency.site-key=as",
                        "azs.arcaptcha.agency.secret-key=ak",
                        "azs.arcaptcha.customer.site-key=cs",
                        "azs.arcaptcha.customer.secret-key=ck",
                        "azs.arcaptcha.connect-timeout=2s",
                        "azs.arcaptcha.read-timeout=5s",
                        "azs.arcaptcha.tls.skip-verify=true")
                .run(context -> {
                    assertThat(context).hasSingleBean(ArcaptchaClient.class);
                    ArcaptchaProperties p = context.getBean(ArcaptchaProperties.class);
                    assertThat(p.bank().siteKey()).isEqualTo("bs");
                    assertThat(p.agency().secretKey()).isEqualTo("ak");
                    assertThat(p.customer().siteKey()).isEqualTo("cs");
                    assertThat(context.getBean(MeterRegistry.class).get("azs.tls.skip.verify")
                            .tag("service", "arcaptcha").gauge().value()).isEqualTo(1.0);
                });
    }
}
