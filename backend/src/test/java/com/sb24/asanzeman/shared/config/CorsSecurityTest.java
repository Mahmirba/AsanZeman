package com.sb24.asanzeman.shared.config;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sb24.asanzeman.auth.domain.port.out.JwtBlacklistPort;
import com.sb24.asanzeman.shared.web.ProblemDetailExceptionHandler;
import com.sb24.asanzeman.shared.web.ProblemDetailSecurityHandlers;
import java.util.List;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** D81: only the configured UI origins may call the API from a browser; with none configured nobody may. */
class CorsSecurityTest {

    private static final String UI = "http://10.1.2.3:4200";

    @WebMvcTest(controllers = SecurityConfigurationTest.ProbeController.class,
            properties = "azs.cors.allowed-origins= http://10.1.2.3:4200/ , https://panel.example")
    @Import({SecurityConfigurationTest.ProbeController.class, SecurityConfigurationTest.Decoder.class,
            ProblemDetailExceptionHandler.class, ProblemDetailSecurityHandlers.class, SecurityConfiguration.class})
    @Nested
    class WithOrigins {

        @Autowired
        MockMvc mvc;

        @MockitoBean
        JwtBlacklistPort blacklist;

        @Test
        void aPreflightFromTheUiIsAnsweredWithoutAToken() throws Exception {
            mvc.perform(options("/api/probe/admin").header("Origin", UI)
                            .header("Access-Control-Request-Method", "POST")
                            .header("Access-Control-Request-Headers", "authorization,content-type"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", UI))
                    .andExpect(header().string("Access-Control-Max-Age", "3600"))
                    .andExpect(header().doesNotExist("Access-Control-Allow-Credentials"));
        }

        @Test
        void anActualCallFromTheUiCarriesTheCorsHeadersAndStillNeedsAToken() throws Exception {
            mvc.perform(get("/api/probe/admin").header("Origin", "https://panel.example"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().string("Access-Control-Allow-Origin", "https://panel.example"))
                    .andExpect(header().string("Access-Control-Expose-Headers", "Content-Disposition, X-Correlation-Id"));
        }

        @Test
        void anotherOriginIsRefused() throws Exception {
            mvc.perform(options("/api/probe/admin").header("Origin", "https://evil.example")
                            .header("Access-Control-Request-Method", "GET"))
                    .andExpect(status().isForbidden())
                    .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
        }
    }

    @WebMvcTest(controllers = SecurityConfigurationTest.ProbeController.class)
    @Import({SecurityConfigurationTest.ProbeController.class, SecurityConfigurationTest.Decoder.class,
            ProblemDetailExceptionHandler.class, ProblemDetailSecurityHandlers.class, SecurityConfiguration.class})
    @Nested
    class WithoutOrigins {

        @Autowired
        MockMvc mvc;

        @MockitoBean
        JwtBlacklistPort blacklist;

        @Test
        void noOriginGetsCorsHeaders() throws Exception {
            mvc.perform(options("/api/probe/admin").header("Origin", UI)
                            .header("Access-Control-Request-Method", "GET"))
                    .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
        }
    }

    @Test
    void aStarIsRefusedAtStart() {
        assertThatThrownBy(() -> new SecurityConfiguration().corsConfigurationSource(List.of("*")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.cors.allowed-origins");
    }
}
