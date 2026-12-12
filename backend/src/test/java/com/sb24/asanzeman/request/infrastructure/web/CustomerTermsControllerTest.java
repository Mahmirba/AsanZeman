package com.sb24.asanzeman.request.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class CustomerTermsControllerTest {

    @Test
    void theIssuanceFeeComesFromTheSetting() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new CustomerTermsController(1_500_000)).build();

        mvc.perform(get("/api/customer/terms")).andExpect(status().isOk())
                .andExpect(jsonPath("$.issuanceFee").value(1_500_000));
    }

    @Test
    void aFeeThatIsNotPositiveStopsTheStart() {
        assertThatThrownBy(() -> new CustomerTermsController(0)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.request.issuance-fee");
    }

    @Test
    void onlyACustomerSessionMayCallIt() {
        assertThat(CustomerTermsController.class.getAnnotation(PreAuthorize.class).value())
                .isEqualTo("hasRole('CUSTOMER')");
    }
}
