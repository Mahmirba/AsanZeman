package com.sb24.asanzeman.request.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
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
import com.sb24.asanzeman.request.domain.model.PageResult;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.request.domain.port.in.AgencyProfile;
import com.sb24.asanzeman.request.domain.port.in.AgencyProfileUseCase;
import com.sb24.asanzeman.request.domain.port.in.CancelRequestUseCase;
import com.sb24.asanzeman.request.domain.port.in.GetRequestUseCase;
import com.sb24.asanzeman.request.domain.port.in.ListBranchesUseCase;
import com.sb24.asanzeman.request.domain.port.in.LookupCustomerUseCase;
import com.sb24.asanzeman.request.domain.port.in.RegisterRequestCommand;
import com.sb24.asanzeman.request.domain.port.in.RegisterRequestUseCase;
import com.sb24.asanzeman.request.domain.port.in.RegisteredRequest;
import com.sb24.asanzeman.request.domain.port.in.SearchRequestsUseCase;
import com.sb24.asanzeman.request.domain.model.RequestSearchCriteria;
import com.sb24.asanzeman.shared.config.ClockConfiguration;
import com.sb24.asanzeman.shared.config.SecurityConfiguration;
import com.sb24.asanzeman.shared.web.ProblemDetailExceptionHandler;
import com.sb24.asanzeman.shared.web.ProblemDetailSecurityHandlers;
import com.sb24.asanzeman.support.TestKeys;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * The agency panel's endpoints behind the real security chain, with real RS256 tokens: only an AGENCY session reaches
 * them, the agency always comes from the token, and malformed input is a 400 problem, never a 500.
 */
@WebMvcTest(controllers = {AgencyRequestController.class, AgencyPanelController.class})
@Import({AgencyApiSecurityTest.Decoder.class, ProblemDetailExceptionHandler.class,
        ProblemDetailSecurityHandlers.class, SecurityConfiguration.class, ClockConfiguration.class})
class AgencyApiSecurityTest {

    private static final String ISSUER = "asanzeman";
    private static final String PRIVATE = TestKeys.pem("PRIVATE KEY", TestKeys.pair().getPrivate().getEncoded());
    private static final String PUBLIC = TestKeys.pem("PUBLIC KEY", TestKeys.pair().getPublic().getEncoded());
    private static final UUID AGENCY = UUID.randomUUID();
    private static final String NATIONAL_CODE = "0012345679";
    private static final String REGISTER_BODY = "{\"nationalCode\":\"" + NATIONAL_CODE
            + "\",\"branchCode\":\"0123\",\"amount\":1000,\"dueDate\":\"1405/11/01\"}";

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
    RegisterRequestUseCase register;
    @MockitoBean
    SearchRequestsUseCase search;
    @MockitoBean
    GetRequestUseCase details;
    @MockitoBean
    CancelRequestUseCase cancel;
    @MockitoBean
    AgencyProfileUseCase profile;
    @MockitoBean
    ListBranchesUseCase branches;
    @MockitoBean
    LookupCustomerUseCase lookup;

    private static String bearer(Role role, UUID subjectId) {
        Instant now = Instant.now();
        var session = new Session(subjectId, "Sky Travel", role, role == Role.BRANCH ? "0123" : null);
        return "Bearer " + new NimbusAccessTokenIssuer(JwtSupport.encoder(PRIVATE, PUBLIC), ISSUER)
                .issue(session, UUID.randomUUID(), UUID.randomUUID().toString(), now, now.plusSeconds(900));
    }

    /** Every endpoint of the agency panel, as the UI calls it. */
    private static List<MockHttpServletRequestBuilder> everyEndpoint() {
        UUID id = UUID.randomUUID();
        return List.of(
                get("/api/agency/profile"),
                get("/api/agency/branches").param("q", "01"),
                post("/api/agency/customers/lookup").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nationalCode\":\"" + NATIONAL_CODE + "\"}"),
                post("/api/agency/requests").contentType(MediaType.APPLICATION_JSON).content(REGISTER_BODY),
                get("/api/agency/requests"),
                get("/api/agency/requests/export"),
                get("/api/agency/requests/" + id),
                post("/api/agency/requests/" + id + "/cancel").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"CANCEL\"}"));
    }

    @Test
    void withoutATokenEveryEndpointIs401() throws Exception {
        for (var call : everyEndpoint()) {
            mvc.perform(call).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("auth.unauthenticated"));
        }
    }

    @Test
    void aBankOrCustomerSessionIsForbiddenOnEveryEndpointAndNothingRuns() throws Exception {
        for (Role role : new Role[] {Role.BRANCH, Role.ADMIN, Role.CUSTOMER}) {
            for (var call : everyEndpoint()) {
                mvc.perform(call.header("Authorization", bearer(role, UUID.randomUUID())))
                        .andExpect(status().isForbidden())
                        .andExpect(jsonPath("$.code").value("access.denied"));
            }
        }
        verifyNoInteractions(register, search, details, cancel, profile, branches, lookup);
    }

    @Test
    void anAgencySessionReachesThemAndTheAgencyIsTheOneInTheToken() throws Exception {
        when(profile.profile(AGENCY)).thenReturn(new AgencyProfile("Sky Travel", "0042"));
        when(register.register(any())).thenReturn(new RegisteredRequest(UUID.randomUUID(), "012300420508300001",
                RequestStatus.REGISTERED_AT_AGENCY));
        when(search.search(any(), anyInt(), anyInt())).thenReturn(new PageResult<>(List.of(), 0, 0, 20));
        String agency = bearer(Role.AGENCY, AGENCY);

        mvc.perform(get("/api/agency/profile").header("Authorization", agency)).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Sky Travel"));
        mvc.perform(post("/api/agency/requests").header("Authorization", agency)
                .contentType(MediaType.APPLICATION_JSON).content(REGISTER_BODY)).andExpect(status().isCreated());
        // an agency id in the query string is not a filter and changes nothing
        mvc.perform(get("/api/agency/requests").param("agencyId", UUID.randomUUID().toString())
                .header("Authorization", agency)).andExpect(status().isOk());

        var command = ArgumentCaptor.forClass(RegisterRequestCommand.class);
        verify(register).register(command.capture());
        assertThat(command.getValue().agencyId()).isEqualTo(AGENCY);
        var criteria = ArgumentCaptor.forClass(RequestSearchCriteria.class);
        verify(search).search(criteria.capture(), anyInt(), anyInt());
        assertThat(criteria.getValue().agencyId()).isEqualTo(AGENCY);
    }

    @Test
    void malformedInputIsA400ProblemNotA500() throws Exception {
        String agency = bearer(Role.AGENCY, AGENCY);

        // a companion that is null
        mvc.perform(post("/api/agency/requests").header("Authorization", agency)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(REGISTER_BODY.replace("}", ",\"companions\":[null]}")))
                .andExpect(status().isBadRequest());
        // not JSON, and a wrong type
        mvc.perform(post("/api/agency/requests").header("Authorization", agency)
                .contentType(MediaType.APPLICATION_JSON).content("{nope")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/agency/requests").header("Authorization", agency)
                        .contentType(MediaType.APPLICATION_JSON).content(REGISTER_BODY.replace("1000", "\"lots\"")))
                .andExpect(status().isBadRequest());
        // paging that is not a number
        mvc.perform(get("/api/agency/requests").param("page", "abc").header("Authorization", agency))
                .andExpect(status().isBadRequest());
        // an id that is not a UUID
        mvc.perform(get("/api/agency/requests/not-a-uuid").header("Authorization", agency))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/agency/requests/not-a-uuid/cancel").header("Authorization", agency)
                .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"CANCEL\"}"))
                .andExpect(status().isBadRequest());
        // a cancel without the confirmed action (D86), or with one that does not exist
        String cancelPath = "/api/agency/requests/" + UUID.randomUUID() + "/cancel";
        mvc.perform(post(cancelPath).header("Authorization", agency)).andExpect(status().isBadRequest());
        mvc.perform(post(cancelPath).header("Authorization", agency).contentType(MediaType.APPLICATION_JSON)
                .content("{}")).andExpect(status().isBadRequest());
        mvc.perform(post(cancelPath).header("Authorization", agency).contentType(MediaType.APPLICATION_JSON)
                .content("{\"action\":\"DELETE\"}")).andExpect(status().isBadRequest());
        // a lookup without a national code
        mvc.perform(post("/api/agency/customers/lookup").header("Authorization", agency)
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isBadRequest());

        verifyNoInteractions(register, details, cancel, lookup);
    }
}
