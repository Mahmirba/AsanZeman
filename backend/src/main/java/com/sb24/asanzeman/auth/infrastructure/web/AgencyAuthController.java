package com.sb24.asanzeman.auth.infrastructure.web;

import com.sb24.asanzeman.auth.domain.port.in.AgencyLoginUseCase;
import com.sb24.asanzeman.shared.web.PublicApi;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Agency sign-in (6.3), in the public part (D59). Kept apart from the customer's sign-in, so either can change on its
 * own. No cookies: the tokens travel in the JSON body (D7).
 */
@PublicApi
@RestController
@RequestMapping("/api/auth/agency")
public class AgencyAuthController {

    private final AgencyLoginUseCase agencyLogin;
    private final Clock clock;

    public AgencyAuthController(AgencyLoginUseCase agencyLogin, Clock clock) {
        this.agencyLogin = agencyLogin;
        this.clock = clock;
    }

    @PostMapping("/login")
    public TokenResponse login(@Valid @RequestBody AgencyLoginRequest body, HttpServletRequest request) {
        return TokenResponse.of(agencyLogin.login(body.username(), body.password(), body.arcaptchaToken(),
                ClientInfos.of(request)), clock);
    }
}
