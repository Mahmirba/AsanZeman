package com.sb24.asanzeman.request.infrastructure.web;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sb24.asanzeman.auth.domain.model.Role;
import com.sb24.asanzeman.auth.domain.model.Session;
import com.sb24.asanzeman.auth.domain.port.out.JwtBlacklistPort;
import com.sb24.asanzeman.auth.infrastructure.security.JwtSupport;
import com.sb24.asanzeman.auth.infrastructure.security.NimbusAccessTokenIssuer;
import com.sb24.asanzeman.request.domain.port.in.CustomerCollateralUseCase;
import com.sb24.asanzeman.request.domain.port.in.CustomerInquiryUseCase;
import com.sb24.asanzeman.request.domain.port.in.CustomerRequestsUseCase;
import com.sb24.asanzeman.shared.config.ClockConfiguration;
import com.sb24.asanzeman.shared.config.SecurityConfiguration;
import com.sb24.asanzeman.shared.web.ProblemDetailExceptionHandler;
import com.sb24.asanzeman.shared.web.ProblemDetailSecurityHandlers;
import com.sb24.asanzeman.support.TestKeys;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * The customer panel's endpoints behind the real security chain, with real RS256 tokens: only a CUSTOMER session reaches
 * them, the customer is always the token's national code, and malformed input is a 400 problem, never a 500.
 */
@WebMvcTest(controllers = {CustomerRequestController.class, CustomerCollateralController.class,
        CustomerInquiryController.class, CustomerTermsController.class})
@Import({CustomerApiSecurityTest.Decoder.class, ProblemDetailExceptionHandler.class,
        ProblemDetailSecurityHandlers.class, SecurityConfiguration.class, ClockConfiguration.class})
@TestPropertySource(properties = "azs.request.issuance-fee=1000000")
class CustomerApiSecurityTest {

    private static final String ISSUER = "asanzeman";
    private static final String PRIVATE = TestKeys.pem("PRIVATE KEY", TestKeys.pair().getPrivate().getEncoded());
    private static final String PUBLIC = TestKeys.pem("PUBLIC KEY", TestKeys.pair().getPublic().getEncoded());
    private static final String NATIONAL_CODE = "0012345679";
    private static final String COLLATERAL_BODY = "{\"cashPercent\":20,\"cashDeposits\":[\"1\"],\"pledgeDeposits\":[]}";

    @TestConfiguration
    static class Decoder {

        @Bean
        JwtDecoder jwtDecoder(JwtBlacklistPort blacklist) {
            return JwtSupport.decoder(PUBLIC, ISSUER, blacklist);
        }
    }

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JwtBlacklistPort blacklist;
    @MockitoBean
    CustomerRequestsUseCase requests;
    @MockitoBean
    CustomerCollateralUseCase collateral;
    @MockitoBean
    CustomerInquiryUseCase inquiries;

    private static String bearer(Role role, String subject) {
        Instant now = Instant.now();
        var session = new Session(UUID.randomUUID(), subject, role, role == Role.BRANCH ? "0123" : null);
        return "Bearer " + new NimbusAccessTokenIssuer(JwtSupport.encoder(PRIVATE, PUBLIC), ISSUER)
                .issue(session, UUID.randomUUID(), UUID.randomUUID().toString(), now, now.plusSeconds(900));
    }

    /** Every endpoint of the customer panel, as the UI calls it. */
    private static List<MockHttpServletRequestBuilder> everyEndpoint() {
        String request = "/api/customer/requests/" + UUID.randomUUID();
        return List.of(
                get("/api/customer/requests"),
                get(request),
                get(request + "/deposits"),
                post(request + "/collateral").contentType(MediaType.APPLICATION_JSON).content(COLLATERAL_BODY),
                post(request + "/submit"),
                post(request + "/inquiries"),
                get(request + "/inquiries/latest"),
                get(request + "/inquiries/" + UUID.randomUUID()),
                get("/api/customer/terms"));
    }

    @Test
    void withoutATokenEveryEndpointIs401() throws Exception {
        for (var call : everyEndpoint()) {
            mvc.perform(call).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("auth.unauthenticated"));
        }
    }

    @Test
    void anAgencyOrBankSessionIsForbiddenOnEveryEndpointAndNothingRuns() throws Exception {
        // an agency or bank token whose subject happens to be the customer's national code is still refused
        for (Role role : new Role[] {Role.AGENCY, Role.BRANCH, Role.ADMIN}) {
            for (var call : everyEndpoint()) {
                mvc.perform(call.header("Authorization", bearer(role, NATIONAL_CODE)))
                        .andExpect(status().isForbidden())
                        .andExpect(jsonPath("$.code").value("access.denied"));
            }
        }
        verifyNoInteractions(requests, collateral, inquiries);
    }

    @Test
    void aCustomerSessionReachesThemAndTheCustomerIsTheOneInTheToken() throws Exception {
        UUID id = UUID.randomUUID();
        String request = "/api/customer/requests/" + id;
        when(inquiries.latest(NATIONAL_CODE, id)).thenReturn(Optional.empty());
        String customer = bearer(Role.CUSTOMER, NATIONAL_CODE);

        // a national code in the query string is not used
        mvc.perform(get("/api/customer/requests").param("nationalCode", "1111111111")
                .header("Authorization", customer)).andExpect(status().isOk());
        mvc.perform(get(request + "/deposits").header("Authorization", customer)).andExpect(status().isOk());
        mvc.perform(get(request + "/inquiries/latest").header("Authorization", customer))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/customer/terms").header("Authorization", customer)).andExpect(status().isOk())
                .andExpect(jsonPath("$.issuanceFee").value(1000000));

        verify(requests).list(NATIONAL_CODE);
        verify(collateral).deposits(NATIONAL_CODE, id);
        verify(inquiries).latest(NATIONAL_CODE, id);
    }

    @Test
    void malformedInputIsA400ProblemNotA500() throws Exception {
        String customer = bearer(Role.CUSTOMER, NATIONAL_CODE);
        String collateralPath = "/api/customer/requests/" + UUID.randomUUID() + "/collateral";

        // a deposit number that is null, in either list
        for (String body : new String[] {"{\"cashPercent\":20,\"cashDeposits\":[null]}",
                "{\"cashPercent\":20,\"pledgeDeposits\":[\"1\",null]}"}) {
            mvc.perform(post(collateralPath).header("Authorization", customer)
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        // no cash share, no body, not JSON, a wrong type
        for (String body : new String[] {"{\"cashDeposits\":[\"1\"]}", "", "{nope", "{\"cashPercent\":\"half\"}"}) {
            mvc.perform(post(collateralPath).header("Authorization", customer)
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        // ids that are not UUIDs
        mvc.perform(get("/api/customer/requests/not-a-uuid").header("Authorization", customer))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/customer/requests/not-a-uuid/submit").header("Authorization", customer))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/customer/requests/" + UUID.randomUUID() + "/inquiries/not-a-uuid")
                .header("Authorization", customer)).andExpect(status().isBadRequest());

        verifyNoInteractions(collateral);
        verify(inquiries, never()).get(eq(NATIONAL_CODE), any(), any());
    }
}
