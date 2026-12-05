package com.sb24.asanzeman.shared.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class ApiPartTest {

    @BankApi
    static class BankBean {
    }

    @PublicApi
    static class PublicBean {
    }

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withBean(BankBean.class)
            .withBean(PublicBean.class);

    @Test
    void readsTheSettingAndDefaultsToAll() {
        assertThat(ApiPart.of(null)).isEqualTo(ApiPart.ALL);
        assertThat(ApiPart.of(" ")).isEqualTo(ApiPart.ALL);
        assertThat(ApiPart.of(" bank ")).isEqualTo(ApiPart.BANK);
        assertThat(ApiPart.of("PUBLIC")).isEqualTo(ApiPart.PUBLIC);
    }

    @Test
    void aTypoStopsTheStart() {
        assertThatThrownBy(() -> ApiPart.of("banks"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.api.part");
    }

    @Test
    void allServesBothPartsAndEachPartOnlyItself() {
        assertThat(ApiPart.ALL.serves(ApiPart.BANK)).isTrue();
        assertThat(ApiPart.ALL.serves(ApiPart.PUBLIC)).isTrue();
        assertThat(ApiPart.BANK.serves(ApiPart.PUBLIC)).isFalse();
        assertThat(ApiPart.PUBLIC.serves(ApiPart.BANK)).isFalse();
    }

    @Test
    void theBankPartHasNoPublicControllers() {
        runner.withPropertyValues("azs.api.part=BANK").run(context -> {
            assertThat(context).hasSingleBean(BankBean.class);
            assertThat(context).doesNotHaveBean(PublicBean.class);
        });
    }

    @Test
    void thePublicPartHasNoBankControllers() {
        runner.withPropertyValues("azs.api.part=public").run(context -> {
            assertThat(context).hasSingleBean(PublicBean.class);
            assertThat(context).doesNotHaveBean(BankBean.class);
        });
    }

    @Test
    void withoutTheSettingEverythingIsServed() {
        runner.run(context -> {
            assertThat(context).hasSingleBean(BankBean.class);
            assertThat(context).hasSingleBean(PublicBean.class);
        });
    }

    @Test
    void aBadSettingFailsTheContext() {
        runner.withPropertyValues("azs.api.part=intranet").run(context -> assertThat(context).hasFailed());
    }
}
