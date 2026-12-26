package com.sb24.asanzeman.architecture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

/**
 * The OpenAPI contract is updated first (section 9), so it must at least be valid YAML and describe the agency panel
 * calls that exist. Run from the {@code backend} directory, as Maven does. A checkout of the backend alone has no
 * {@code ../docs}; there the test is skipped, not failed.
 */
class OpenApiContractTest {

    private static Map<String, Object> contract;

    @BeforeAll
    @SuppressWarnings("unchecked")
    static void load() throws IOException {
        Path file = Path.of("..", "docs", "api", "openapi.yaml");
        assumeTrue(Files.exists(file), "no " + file.toAbsolutePath().normalize() + " in this checkout");
        try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            contract = new Yaml().load(reader);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> paths() {
        return (Map<String, Object>) contract.get("paths");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> schemas() {
        return (Map<String, Object>) ((Map<String, Object>) contract.get("components")).get("schemas");
    }

    @Test
    void theAgencyPanelCallsAreDescribed() {
        assertThat(paths()).containsKeys("/auth/bank/login", "/auth/agency/login", "/agency/requests",
                "/agency/requests/export", "/agency/requests/{id}", "/agency/requests/{id}/cancel",
                "/agency/profile", "/agency/branches", "/agency/customers/lookup", "/auth/customer/login",
                "/auth/customer/otp/verify", "/customer/requests", "/customer/requests/{id}",
                "/customer/requests/{requestId}/inquiries", "/customer/requests/{requestId}/inquiries/latest",
                "/customer/requests/{requestId}/inquiries/{runId}", "/customer/terms",
                "/customer/requests/{requestId}/deposits", "/customer/requests/{requestId}/collateral",
                "/customer/requests/{requestId}/submit", "/branch/requests", "/branch/requests/export", "/branch/requests/{id}",
                "/branch/rejection-reasons", "/branch/requests/{id}/lock",
                "/branch/requests/{id}/reject", "/branch/requests/{id}/issue", "/branch/requests/{id}/abandon",
                "/branch/requests/{id}/complete-revocation", "/branch/requests/{id}/force-release",
                "/admin/agencies", "/admin/agencies/{id}", "/admin/rejection-reasons", "/admin/rejection-reasons/{id}");
    }

    @Test
    @SuppressWarnings("unchecked")
    void theRequestsPathHasBothRegisterAndList() {
        Map<String, Object> requests = (Map<String, Object>) paths().get("/agency/requests");

        assertThat(requests).containsKeys("post", "get");
    }

    @Test
    void everySchemaTheAgencyCallsUseIsDefined() {
        assertThat(schemas()).containsKeys("RegisterRequestBody", "RegisteredRequest", "RequestSummary", "RequestPage",
                "RequestDetails", "CancelResult", "TokenResponse");
    }
}
