package com.sb24.asanzeman.auth.application;

import com.sb24.asanzeman.auth.domain.model.ClientInfo;
import com.sb24.asanzeman.auth.domain.model.CustomerChallenge;
import com.sb24.asanzeman.auth.domain.model.CustomerMobileMissingException;
import com.sb24.asanzeman.auth.domain.model.CustomerNotRegisteredException;
import com.sb24.asanzeman.auth.domain.model.IssuedTokens;
import com.sb24.asanzeman.auth.domain.model.OtpChallenge;
import com.sb24.asanzeman.auth.domain.model.OtpExpiredException;
import com.sb24.asanzeman.auth.domain.model.OtpLockedException;
import com.sb24.asanzeman.auth.domain.model.OtpWrongException;
import com.sb24.asanzeman.auth.domain.model.Panel;
import com.sb24.asanzeman.auth.domain.model.RegisteredCustomer;
import com.sb24.asanzeman.auth.domain.model.Role;
import com.sb24.asanzeman.auth.domain.model.Session;
import com.sb24.asanzeman.auth.domain.port.in.CustomerLoginUseCase;
import com.sb24.asanzeman.auth.domain.port.in.StartSessionUseCase;
import com.sb24.asanzeman.auth.domain.port.in.VerifyCaptchaUseCase;
import com.sb24.asanzeman.auth.domain.port.out.OtpChallengeStorePort;
import com.sb24.asanzeman.auth.domain.port.out.OtpGatewayPort;
import com.sb24.asanzeman.auth.domain.port.out.RegisteredCustomerPort;
import com.sb24.asanzeman.shared.model.NationalCode;
import io.micrometer.core.instrument.MeterRegistry;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 6.3 as D72 has it: {@code ARcaptcha → national code → SMS code} and then {@code code check → session}. There is no
 * Yaghut login: a customer may sign in once an agency has registered a request for them (in any status), and the code
 * goes to the mobile saved with their newest request (D21).
 *
 * <p>The session's {@code sub} is the national code, which is how the customer endpoints know whose requests to show.
 * No call here runs in a database transaction: each store call is one statement, and the SMS call must not hold a
 * connection.
 */
@Service
public class CustomerLoginService implements CustomerLoginUseCase {

    private final VerifyCaptchaUseCase captcha;
    private final RegisteredCustomerPort customers;
    private final OtpGatewayPort gateway;
    private final OtpChallengeStorePort challenges;
    private final StartSessionUseCase sessions;
    private final Clock clock;
    private final OtpSettings settings;
    private final MeterRegistry metrics;

    public CustomerLoginService(VerifyCaptchaUseCase captcha, RegisteredCustomerPort customers, OtpGatewayPort gateway,
            OtpChallengeStorePort challenges, StartSessionUseCase sessions, Clock clock, OtpSettings settings,
            MeterRegistry metrics) {
        this.captcha = captcha;
        this.customers = customers;
        this.gateway = gateway;
        this.challenges = challenges;
        this.sessions = sessions;
        this.clock = clock;
        this.settings = settings;
        this.metrics = metrics;
    }

    @Override
    public CustomerChallenge login(String nationalCode, String captchaToken) {
        captcha.verify(Panel.CUSTOMER, captchaToken);

        // the web layer has checked the code already; one that still does not parse has no request either
        String code = NationalCode.parse(nationalCode).orElseThrow(CustomerNotRegisteredException::new).value();
        RegisteredCustomer customer = customers.find(code).orElseThrow(CustomerNotRegisteredException::new);
        if (customer.mobile() == null || customer.mobile().isBlank()) {
            throw new CustomerMobileMissingException();
        }
        Instant now = clock.instant();
        if (challenges.isLocked(code, now)) {
            throw new OtpLockedException();
        }

        String mobile = customer.mobile().trim();
        String otpId = gateway.send(mobile);
        metrics.counter("azs.otp.sent").increment();
        UUID id = UUID.randomUUID();
        challenges.save(new OtpChallenge(id, code, mobile, otpId, UUID.randomUUID(), now, false));
        return new CustomerChallenge(id, settings.validity().toSeconds());
    }

    @Override
    public IssuedTokens verifyOtp(UUID challengeId, String code, ClientInfo client) {
        Instant now = clock.instant();
        OtpChallenge challenge = challenges.find(challengeId).filter(c -> !c.verified())
                .orElseThrow(OtpExpiredException::new);
        if (!challenge.sentAt().plus(settings.validity()).isAfter(now)) {
            throw new OtpExpiredException();
        }
        String nationalCode = challenge.nationalCode();
        // the attempt is counted before the code is checked, so guesses sent in parallel cannot get past the limit
        if (!challenges.reserveAttempt(nationalCode, now, settings.maxWrongAttempts())) {
            throw new OtpLockedException();
        }
        boolean right;
        try {
            right = gateway.validate(challenge.mobile(), challenge.otpId(), code);
        } catch (RuntimeException e) {
            challenges.releaseAttempt(nationalCode); // the code was not checked, so it is not a wrong one
            throw e;
        }
        if (!right) {
            boolean locked = challenges.lockIfReached(nationalCode, now, settings.maxWrongAttempts(),
                    settings.lockout());
            throw locked ? new OtpLockedException() : new OtpWrongException();
        }
        if (!challenges.markVerified(challenge.id())) {
            challenges.releaseAttempt(nationalCode);
            throw new OtpExpiredException(); // the same code was used by another request at the same time
        }
        challenges.clearWrong(challenge.nationalCode());

        UUID subjectId = UUID.nameUUIDFromBytes(("customer:" + challenge.nationalCode()).getBytes(StandardCharsets.UTF_8));
        return sessions.start(new Session(subjectId, challenge.nationalCode(), Role.CUSTOMER, null),
                challenge.familyId(), now.plus(settings.sessionTtl()), client);
    }
}
