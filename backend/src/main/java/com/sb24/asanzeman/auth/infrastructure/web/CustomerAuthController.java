package com.sb24.asanzeman.auth.infrastructure.web;

import com.sb24.asanzeman.auth.domain.model.CustomerChallenge;
import com.sb24.asanzeman.auth.domain.port.in.CustomerLoginUseCase;
import com.sb24.asanzeman.shared.web.PublicApi;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Customer sign-in in two steps, the password and then the SMS code (6.3, D53), in the public part (D59). Kept apart
 * from the agency's sign-in, so either can change on its own.
 */
@PublicApi
@RestController
@RequestMapping("/api/auth/customer")
public class CustomerAuthController {

    private final CustomerLoginUseCase customerLogin;
    private final Clock clock;

    public CustomerAuthController(CustomerLoginUseCase customerLogin, Clock clock) {
        this.customerLogin = customerLogin;
        this.clock = clock;
    }

    @PostMapping("/login")
    public CustomerChallenge login(@Valid @RequestBody CustomerLoginRequest body) {
        return customerLogin.login(body.username(), body.password(), body.arcaptchaToken());
    }

    @PostMapping("/otp/verify")
    public TokenResponse verifyOtp(@Valid @RequestBody OtpVerifyRequest body, HttpServletRequest request) {
        return TokenResponse.of(customerLogin.verifyOtp(body.challengeId(), body.code(), ClientInfos.of(request)),
                clock);
    }
}
