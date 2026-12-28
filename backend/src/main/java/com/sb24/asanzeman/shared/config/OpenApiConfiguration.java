package com.sb24.asanzeman.shared.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The document springdoc serves at {@code /v3/api-docs} and shows on {@code /swagger-ui.html} (D80). It is made from
 * the code; the hand-written contract is still {@code docs/api/openapi.yaml}. Every call is marked as needing the
 * bearer token, so the page's Authorize button sends it; the few public calls simply ignore it.
 */
@Configuration(proxyBeanMethods = false)
public class OpenApiConfiguration {

    public static final String BEARER = "bearerJwt";

    @Bean
    OpenAPI asanZemanOpenApi() {
        return new OpenAPI()
                .info(new Info().title("Asan Zeman API").version("v1")
                        .description("Travel-return guarantee issuance. Errors are RFC 7807 Problem Details; "
                                + "quote their correlationId when reporting one."))
                .components(new Components().addSecuritySchemes(BEARER,
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList(BEARER));
    }
}
