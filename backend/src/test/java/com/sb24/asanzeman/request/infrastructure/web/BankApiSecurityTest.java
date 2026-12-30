package com.sb24.asanzeman.request.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sb24.asanzeman.auth.domain.model.Role;
import com.sb24.asanzeman.auth.domain.model.Session;
import com.sb24.asanzeman.auth.domain.port.out.JwtBlacklistPort;
import com.sb24.asanzeman.auth.infrastructure.security.JwtSupport;
import com.sb24.asanzeman.auth.infrastructure.security.NimbusAccessTokenIssuer;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.request.domain.port.in.AdminReferenceUseCase;
import com.sb24.asanzeman.request.domain.port.in.BranchCommand;
import com.sb24.asanzeman.request.domain.port.in.BranchQueryUseCase;
import com.sb24.asanzeman.request.domain.port.in.BranchReviewUseCase;
import com.sb24.asanzeman.request.domain.port.in.ReviewResult;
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
 * The bank panel's endpoints (branch and admin) behind the real security chain, with real RS256 tokens: agency and
 * customer sessions never reach them, the admin endpoints and the forced release are the admin's only, the branch user
 * and their branch always come from the token, and malformed input is a 400 problem, never a 500.
 */
@WebMvcTest(controllers = {BranchRequestController.class, BranchAgencyController.class,
        AdminReferenceController.class})
@Import({BankApiSecurityTest.Decoder.class, ProblemDetailExceptionHandler.class,
        ProblemDetailSecurityHandlers.class, SecurityConfiguration.class, ClockConfiguration.class})
class BankApiSecurityTest {

    private static final String ISSUER = "asanzeman";
    private static final String PRIVATE = TestKeys.pem("PRIVATE KEY", TestKeys.pair().getPrivate().getEncoded());
    private static final String PUBLIC = TestKeys.pem("PUBLIC KEY", TestKeys.pair().getPublic().getEncoded());
    private static final UUID USER = UUID.randomUUID();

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
    BranchQueryUseCase queries;
    @MockitoBean
    BranchReviewUseCase reviews;
    @MockitoBean
    AdminReferenceUseCase admin;

    private static String bearer(Role role, UUID subjectId) {
        Instant now = Instant.now();
        boolean bank = role == Role.BRANCH || role == Role.ADMIN;
        var session = new Session(subjectId, "ali.rezaei", role, bank ? "0123" : null);
        return "Bearer " + new NimbusAccessTokenIssuer(JwtSupport.encoder(PRIVATE, PUBLIC), ISSUER)
                .issue(session, UUID.randomUUID(), UUID.randomUUID().toString(), now, now.plusSeconds(900));
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder call, String body) {
        return call.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    /** The branch panel's endpoints that a branch user may call. */
    private static List<MockHttpServletRequestBuilder> branchEndpoints() {
        String request = "/api/branch/requests/" + UUID.randomUUID();
        return List.of(
                get("/api/branch/requests"),
                get("/api/branch/requests/export"),
                get(request),
                get("/api/branch/rejection-reasons"),
                get("/api/branch/agencies"),
                post(request + "/lock"),
                json(post(request + "/reject"), "{\"reasonId\":\"" + UUID.randomUUID() + "\",\"comment\":\"x\"}"),
                json(post(request + "/issue"), "{\"guaranteeNumber\":\"12345\"}"),
                post(request + "/abandon"),
                post(request + "/complete-revocation"));
    }

    /** The endpoints only an admin may call. */
    private static List<MockHttpServletRequestBuilder> adminEndpoints() {
        UUID id = UUID.randomUUID();
        return List.of(
                json(post("/api/branch/requests/" + id + "/force-release"), "{\"reason\":\"left for the day\"}"),
                get("/api/admin/agencies"),
                get("/api/admin/agencies/lookup").param("nationalId", "10101234567"),
                json(post("/api/admin/agencies"), "{\"nationalId\":\"10101234567\"}"),
                json(put("/api/admin/agencies/" + id), "{\"cif\":\"1\",\"code\":\"0042\",\"name\":\"Sky\"}"),
                get("/api/admin/rejection-reasons"),
                json(post("/api/admin/rejection-reasons"), "{\"kind\":\"ISSUANCE\",\"text\":\"x\"}"),
                json(put("/api/admin/rejection-reasons/" + id), "{\"kind\":\"ISSUANCE\",\"text\":\"x\"}"));
    }

    private static List<MockHttpServletRequestBuilder> everyEndpoint() {
        return java.util.stream.Stream.concat(branchEndpoints().stream(), adminEndpoints().stream()).toList();
    }

    @Test
    void withoutATokenEveryEndpointIs401() throws Exception {
        for (var call : everyEndpoint()) {
            mvc.perform(call).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("auth.unauthenticated"));
        }
    }

    @Test
    void anAgencyOrCustomerSessionIsForbiddenOnEveryEndpointAndNothingRuns() throws Exception {
        for (Role role : new Role[] {Role.AGENCY, Role.CUSTOMER}) {
            for (var call : everyEndpoint()) {
                mvc.perform(call.header("Authorization", bearer(role, UUID.randomUUID())))
                        .andExpect(status().isForbidden())
                        .andExpect(jsonPath("$.code").value("access.denied"));
            }
        }
        verifyNoInteractions(queries, reviews, admin);
    }

    @Test
    void aBranchUserIsForbiddenOnTheAdminEndpointsAndNothingRuns() throws Exception {
        for (var call : adminEndpoints()) {
            mvc.perform(call.header("Authorization", bearer(Role.BRANCH, USER)))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("access.denied"));
        }
        verifyNoInteractions(reviews, admin);
    }

    @Test
    void aBranchUserActsAsTheUserAndBranchInTheToken() throws Exception {
        UUID id = UUID.randomUUID();
        when(reviews.take(any())).thenReturn(new ReviewResult(id, RequestStatus.UNDER_ACTION, "ali.rezaei",
                Instant.now()));

        // a branch code in the query string is not used
        mvc.perform(post("/api/branch/requests/" + id + "/lock").param("branchCode", "9999")
                .header("Authorization", bearer(Role.BRANCH, USER))).andExpect(status().isOk());

        var command = ArgumentCaptor.forClass(BranchCommand.class);
        verify(reviews).take(command.capture());
        assertThat(command.getValue().requestId()).isEqualTo(id);
        assertThat(command.getValue().user().id()).isEqualTo(USER);
        assertThat(command.getValue().user().name()).isEqualTo("ali.rezaei");
        assertThat(command.getValue().user().branchCode()).isEqualTo("0123");
        assertThat(command.getValue().user().admin()).isFalse();
    }

    @Test
    void anAdminReachesTheAdminEndpoints() throws Exception {
        String token = bearer(Role.ADMIN, USER);

        mvc.perform(get("/api/admin/agencies").header("Authorization", token)).andExpect(status().isOk());
        mvc.perform(get("/api/admin/rejection-reasons").header("Authorization", token)).andExpect(status().isOk());
        mvc.perform(get("/api/branch/agencies").header("Authorization", token)).andExpect(status().isOk());

        verify(admin, org.mockito.Mockito.times(2)).agencies();
        verify(admin).reasons();
    }

    @Test
    void malformedInputIsA400ProblemNotA500() throws Exception {
        String branch = bearer(Role.BRANCH, USER);
        String request = "/api/branch/requests/" + UUID.randomUUID();

        // a rejection without a reason or a comment, or with a reason that is not a UUID
        for (String body : new String[] {"{\"comment\":\"x\"}", "{\"reasonId\":\"" + UUID.randomUUID() + "\"}",
                "{\"reasonId\":\"nope\",\"comment\":\"x\"}", "", "{nope"}) {
            mvc.perform(json(post(request + "/reject"), body).header("Authorization", branch))
                    .andExpect(status().isBadRequest());
        }
        // an issue without a guarantee number
        mvc.perform(json(post(request + "/issue"), "{\"guaranteeNumber\":\" \"}").header("Authorization", branch))
                .andExpect(status().isBadRequest());
        // paging that is not a number, an id that is not a UUID
        mvc.perform(get("/api/branch/requests").param("size", "many").header("Authorization", branch))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/branch/requests/not-a-uuid").header("Authorization", branch))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/branch/requests/not-a-uuid/lock").header("Authorization", branch))
                .andExpect(status().isBadRequest());
        // a forced release without a reason
        mvc.perform(json(post(request + "/force-release"), "{}").header("Authorization", bearer(Role.ADMIN, USER)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(reviews);
    }
}
