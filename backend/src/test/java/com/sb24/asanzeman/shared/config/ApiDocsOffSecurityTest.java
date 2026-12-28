package com.sb24.asanzeman.shared.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sb24.asanzeman.auth.domain.port.out.JwtBlacklistPort;
import com.sb24.asanzeman.shared.web.ProblemDetailExceptionHandler;
import com.sb24.asanzeman.shared.web.ProblemDetailSecurityHandlers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** D80: with {@code springdoc.api-docs.enabled=false} the open docs chain is gone and the addresses need a token. */
@WebMvcTest(controllers = SecurityConfigurationTest.ProbeController.class,
        properties = "springdoc.api-docs.enabled=false")
@Import({SecurityConfigurationTest.ProbeController.class, SecurityConfigurationTest.Decoder.class,
        ProblemDetailExceptionHandler.class, ProblemDetailSecurityHandlers.class, SecurityConfiguration.class})
class ApiDocsOffSecurityTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JwtBlacklistPort blacklist;

    @Test
    void theDocsAddressesAre401WhenTheDocsAreOff() throws Exception {
        mvc.perform(get("/v3/api-docs")).andExpect(status().isUnauthorized());
        mvc.perform(get("/swagger-ui.html")).andExpect(status().isUnauthorized());
        mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isUnauthorized());
    }
}
