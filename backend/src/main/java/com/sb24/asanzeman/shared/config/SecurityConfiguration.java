package com.sb24.asanzeman.shared.config;

import com.sb24.asanzeman.shared.web.CorrelationIdFilter;
import com.sb24.asanzeman.shared.web.ProblemDetailSecurityHandlers;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.util.matcher.AnyRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * D7: stateless, no cookies, no CSRF; every call carries {@code Authorization: Bearer <access token>}, an RS256 JWT
 * whose {@code role} claim becomes the authority {@code ROLE_<role>}. The decoder also rejects tokens revoked at logout.
 * The login and refresh endpoints are public; everything else needs a token, and 401/403 are Problem Details (D48).
 */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
public class SecurityConfiguration {

    static final String[] PUBLIC = {
            "/actuator/health", "/actuator/health/**", "/actuator/info", "/actuator/prometheus",
            "/api/auth/*/login", "/api/auth/customer/otp/verify", "/api/auth/refresh"
    };

    static final String ROLE_CLAIM = "role";

    /** springdoc's own addresses: the JSON (and its groups) and the Swagger UI page with its scripts and styles. */
    static final String[] API_DOCS = {"/v3/api-docs", "/v3/api-docs/**", "/v3/api-docs.yaml", "/swagger-ui.html",
            "/swagger-ui/**"};

    /**
     * D80: the API docs and the Swagger page are open without a token, but only while
     * {@code springdoc.api-docs.enabled=true}; with {@code false} this chain is not there and the addresses fall to the
     * main chain (401). Trying a call from the page still needs a token (the Authorize button). The page loads its own
     * scripts and styles, so it gets a CSP that allows them from this server only, instead of the API's
     * {@code default-src 'none'}. Ordered first, as the main chain matches every request.
     */
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    @ConditionalOnProperty(name = "springdoc.api-docs.enabled", havingValue = "true", matchIfMissing = true)
    SecurityFilterChain apiDocsSecurityFilterChain(HttpSecurity http) throws Exception {
        return http
                .securityMatcher(API_DOCS)
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(b -> b.disable())
                .formLogin(f -> f.disable())
                .logout(l -> l.disable())
                .requestCache(c -> c.disable())
                .headers(h -> h
                        .httpStrictTransportSecurity(s -> s.includeSubDomains(true).maxAgeInSeconds(31_536_000)
                                .requestMatcher(AnyRequestMatcher.INSTANCE))
                        .contentSecurityPolicy(c -> c.policyDirectives("default-src 'self'; img-src 'self' data:; "
                                + "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"))
                        .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER)))
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .build();
    }

    /**
     * D81: the browser may call the API from these UI origins only ({@code azs.cors.allowed-origins}, comma separated,
     * e.g. {@code http://10.1.2.3:4200,https://panel.bank.ir}: scheme, host and port, no path). Empty, the default,
     * means no cross-origin calls at all: the UI is then served behind the same address as the API. No cookies are
     * used (D7), so credentials stay off and the token travels in {@code Authorization}. {@code *} is refused.
     */
    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${azs.cors.allowed-origins:}") List<String> allowedOrigins) {
        List<String> origins = allowedOrigins.stream().map(String::trim).filter(o -> !o.isEmpty())
                .map(o -> o.endsWith("/") ? o.substring(0, o.length() - 1) : o).toList();
        if (origins.contains("*")) {
            throw new IllegalStateException("azs.cors.allowed-origins must list the UI addresses (for example "
                    + "http://10.1.2.3:4200); '*' would let any web site call the API");
        }
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        if (origins.isEmpty()) {
            return source;
        }
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(origins);
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept", "Accept-Language",
                CorrelationIdFilter.HEADER));
        // the UI reads the file name of a CSV export and may show the correlation ID of a failed call
        cors.setExposedHeaders(List.of("Content-Disposition", CorrelationIdFilter.HEADER));
        cors.setAllowCredentials(false);
        cors.setMaxAge(3600L);
        source.registerCorsConfiguration("/api/**", cors);
        return source;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ProblemDetailSecurityHandlers handlers,
            JwtDecoder jwtDecoder, JwtAuthenticationConverter jwtAuthenticationConverter,
            CorsConfigurationSource corsConfigurationSource) throws Exception {
        return http
                // before authentication, so a preflight (OPTIONS, which carries no token) is answered here
                .cors(c -> c.configurationSource(corsConfigurationSource))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(b -> b.disable())
                .formLogin(f -> f.disable())
                .logout(l -> l.disable())
                .requestCache(c -> c.disable())
                .headers(h -> h
                        // the panels are served over HTTPS only, so HSTS is always sent, also behind a TLS proxy
                        .httpStrictTransportSecurity(s -> s.includeSubDomains(true).maxAgeInSeconds(31_536_000)
                                .requestMatcher(AnyRequestMatcher.INSTANCE))
                        // an API answers JSON, so no page content may load from it and nobody may frame it
                        .contentSecurityPolicy(c -> c.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                        .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER)))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(PUBLIC).permitAll()
                        // metrics and the like are for ops: no customer, agency or branch token may read them
                        .requestMatchers("/actuator/**").hasRole("ADMIN")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o
                        .jwt(j -> j.decoder(jwtDecoder).jwtAuthenticationConverter(jwtAuthenticationConverter))
                        .authenticationEntryPoint(handlers)
                        .accessDeniedHandler(handlers))
                .exceptionHandling(e -> e
                        .authenticationEntryPoint(handlers)
                        .accessDeniedHandler(handlers))
                .build();
    }

    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(jwt -> {
            String role = jwt.getClaimAsString(ROLE_CLAIM);
            return role == null ? List.of() : List.of(new SimpleGrantedAuthority("ROLE_" + role));
        });
        return converter;
    }
}
