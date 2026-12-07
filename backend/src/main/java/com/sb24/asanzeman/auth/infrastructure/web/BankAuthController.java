package com.sb24.asanzeman.auth.infrastructure.web;

import com.sb24.asanzeman.auth.domain.port.in.BankLoginUseCase;
import com.sb24.asanzeman.shared.web.BankApi;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Bank user sign-in (6.2), in the bank part only (D59). No cookies: the tokens travel in the JSON body (D7). */
@BankApi
@RestController
@RequestMapping("/api/auth/bank")
public class BankAuthController {

    private final BankLoginUseCase bankLogin;
    private final Clock clock;

    public BankAuthController(BankLoginUseCase bankLogin, Clock clock) {
        this.bankLogin = bankLogin;
        this.clock = clock;
    }

    @PostMapping("/login")
    public TokenResponse login(@Valid @RequestBody BankLoginRequest body, HttpServletRequest request) {
        return TokenResponse.of(bankLogin.login(body.username(), body.password(), body.arcaptchaToken(),
                ClientInfos.of(request)), clock);
    }
}
