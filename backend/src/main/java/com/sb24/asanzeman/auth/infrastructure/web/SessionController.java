package com.sb24.asanzeman.auth.infrastructure.web;

import com.sb24.asanzeman.auth.domain.model.Role;
import com.sb24.asanzeman.auth.domain.port.in.LogoutUseCase;
import com.sb24.asanzeman.auth.domain.port.in.RefreshSessionUseCase;
import com.sb24.asanzeman.auth.infrastructure.security.NimbusAccessTokenIssuer;
import com.sb24.asanzeman.shared.web.ApiPart;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Refresh and logout (6, D7), in both parts of the API. A part refreshes the sessions of its own users only (D59): the
 * bank part BRANCH and ADMIN, the public part AGENCY (a customer has no refresh token).
 */
@RestController
@RequestMapping("/api/auth")
public class SessionController {

    private final RefreshSessionUseCase refresh;
    private final LogoutUseCase logout;
    private final Clock clock;
    private final Set<Role> refreshable;

    public SessionController(RefreshSessionUseCase refresh, LogoutUseCase logout, Clock clock,
            @Value("${" + ApiPart.PROPERTY + ":ALL}") String part) {
        this.refresh = refresh;
        this.logout = logout;
        this.clock = clock;
        this.refreshable = refreshable(ApiPart.of(part));
    }

    static Set<Role> refreshable(ApiPart part) {
        return switch (part) {
            case BANK -> EnumSet.of(Role.BRANCH, Role.ADMIN);
            case PUBLIC -> EnumSet.of(Role.AGENCY);
            case ALL -> EnumSet.of(Role.BRANCH, Role.ADMIN, Role.AGENCY);
        };
    }

    @PostMapping("/refresh")
    public TokenResponse refresh(@Valid @RequestBody RefreshRequest body, HttpServletRequest request) {
        return TokenResponse.of(refresh.refresh(body.refreshToken(), refreshable, ClientInfos.of(request)), clock);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@AuthenticationPrincipal Jwt jwt, HttpServletRequest request) {
        // the session comes from the access token itself, so no refresh token of it survives a logout
        String sid = jwt.getClaimAsString(NimbusAccessTokenIssuer.SESSION_CLAIM);
        logout.logout(jwt.getId(), jwt.getExpiresAt(), jwt.getSubject(), sid == null ? null : UUID.fromString(sid),
                ClientInfos.of(request));
    }
}
