package com.sb24.asanzeman.auth.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.sb24.asanzeman.auth.domain.model.CaptchaFailedException;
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
import com.sb24.asanzeman.auth.domain.port.in.StartSessionUseCase;
import com.sb24.asanzeman.auth.domain.port.in.VerifyCaptchaUseCase;
import com.sb24.asanzeman.auth.domain.port.out.OtpChallengeStorePort;
import com.sb24.asanzeman.auth.domain.port.out.OtpGatewayPort;
import com.sb24.asanzeman.auth.domain.port.out.RegisteredCustomerPort;
import com.sb24.asanzeman.shared.model.DomainException;
import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import com.sb24.asanzeman.support.MutableClock;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class CustomerLoginServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-23T10:00:00Z");
    private static final OtpSettings SETTINGS = new OtpSettings(Duration.ofSeconds(120), 3, Duration.ofMinutes(15),
            Duration.ofMinutes(30));
    private static final ClientInfo CLIENT = new ClientInfo("10.0.0.5", "Firefox");
    private static final String CODE = "1000000011";

    @Mock
    private VerifyCaptchaUseCase captcha;
    @Mock
    private RegisteredCustomerPort customers;
    @Mock
    private OtpGatewayPort gateway;
    @Mock
    private OtpChallengeStorePort challenges;
    @Mock
    private StartSessionUseCase sessions;

    private CustomerLoginService service;

    private final SimpleMeterRegistry metrics = new SimpleMeterRegistry();

    @BeforeEach
    void setUp() {
        service = new CustomerLoginService(captcha, customers, gateway, challenges, sessions, new MutableClock(NOW),
                SETTINGS, metrics);
        // a customer with attempts left, unless a test says otherwise
        Mockito.lenient().when(challenges.reserveAttempt(CODE, NOW, 3)).thenReturn(true);
    }

    // ---- step 1 ---------------------------------------------------------------------------------------------

    @Test
    void theCodeGoesToTheMobileOfTheNewestRequest() {
        when(customers.find(CODE)).thenReturn(Optional.of(new RegisteredCustomer(CODE, " 09121234567 ")));
        when(gateway.send("09121234567")).thenReturn("otp-1");

        CustomerChallenge challenge = service.login(CODE, "captcha");

        verify(captcha).verify(Panel.CUSTOMER, "captcha");
        var saved = ArgumentCaptor.forClass(OtpChallenge.class);
        verify(challenges).save(saved.capture());
        assertThat(saved.getValue().id()).isEqualTo(challenge.challengeId());
        assertThat(saved.getValue().nationalCode()).isEqualTo(CODE);
        assertThat(saved.getValue().mobile()).isEqualTo("09121234567");
        assertThat(saved.getValue().otpId()).isEqualTo("otp-1");
        assertThat(saved.getValue().familyId()).isNotNull();
        assertThat(saved.getValue().sentAt()).isEqualTo(NOW);
        assertThat(saved.getValue().verified()).isFalse();
        assertThat(challenge.expiresInSeconds()).isEqualTo(120);
        assertThat(metrics.get("azs.otp.sent").counter().count()).isEqualTo(1.0);
    }

    @Test
    void aNationalCodeInPersianDigitsIsReadAsTheSameCustomer() {
        when(customers.find(CODE)).thenReturn(Optional.of(new RegisteredCustomer(CODE, "09121234567")));
        when(gateway.send("09121234567")).thenReturn("otp-1");

        service.login("۱۰۰۰۰۰۰۰۱۱", "captcha");

        verify(customers).find(CODE);
    }

    @Test
    void aFailedCaptchaStopsBeforeAnythingElse() {
        Mockito.doThrow(new CaptchaFailedException()).when(captcha).verify(Panel.CUSTOMER, "bad");

        assertThatThrownBy(() -> service.login(CODE, "bad")).isInstanceOf(CaptchaFailedException.class);
        verifyNoInteractions(customers, gateway);
        assertThat(metrics.find("azs.otp.sent").counter()).isNull();
    }

    @Test
    void aCodeThatIsNotANationalCodeHasNoRequest() {
        assertThatThrownBy(() -> service.login("1234", "c")).isInstanceOf(CustomerNotRegisteredException.class);
        verifyNoInteractions(customers, gateway);
    }

    @Test
    void aCustomerNoAgencyRegisteredCannotSignIn() {
        when(customers.find(CODE)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.login(CODE, "c")).isInstanceOf(CustomerNotRegisteredException.class);
        verifyNoInteractions(gateway);
        verify(challenges, never()).save(any());
    }

    @Test
    void aRequestWithoutAMobileGetsNoCode() {
        when(customers.find(CODE)).thenReturn(Optional.of(new RegisteredCustomer(CODE, null)));

        assertThatThrownBy(() -> service.login(CODE, "c")).isInstanceOf(CustomerMobileMissingException.class);
        verifyNoInteractions(gateway);
    }

    @Test
    void aBlankMobileIsNoMobile() {
        when(customers.find(CODE)).thenReturn(Optional.of(new RegisteredCustomer(CODE, "  ")));

        assertThatThrownBy(() -> service.login(CODE, "c")).isInstanceOf(CustomerMobileMissingException.class);
        verifyNoInteractions(gateway);
    }

    @Test
    void aLockedCustomerGetsNoNewCode() {
        when(customers.find(CODE)).thenReturn(Optional.of(new RegisteredCustomer(CODE, "09121234567")));
        when(challenges.isLocked(CODE, NOW)).thenReturn(true);

        assertThatThrownBy(() -> service.login(CODE, "c")).isInstanceOf(OtpLockedException.class);
        verifyNoInteractions(gateway);
        verify(challenges, never()).save(any());
    }

    @Test
    void aFailureToSendTheCodeKeepsNothing() {
        when(customers.find(CODE)).thenReturn(Optional.of(new RegisteredCustomer(CODE, "09121234567")));
        when(gateway.send("09121234567")).thenThrow(new TemporarilyUnavailableException("Notifier", null));

        assertThatThrownBy(() -> service.login(CODE, "c")).isInstanceOf(TemporarilyUnavailableException.class);
        verify(challenges, never()).save(any());
    }

    // ---- step 2 ---------------------------------------------------------------------------------------------

    private OtpChallenge challenge(Instant sentAt, boolean verified) {
        return new OtpChallenge(UUID.randomUUID(), CODE, "09121234567", "otp-1", UUID.randomUUID(), sentAt, verified);
    }

    @Test
    void aRightCodeStartsA30MinuteSessionForTheCustomerUnderTheSavedFamily() {
        OtpChallenge c = challenge(NOW.minusSeconds(30), false);
        IssuedTokens tokens = new IssuedTokens("jwt", NOW.plusSeconds(1800), null, NOW.plusSeconds(1800));
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(gateway.validate("09121234567", "otp-1", "1234")).thenReturn(true);
        when(challenges.markVerified(c.id())).thenReturn(true);
        var session = ArgumentCaptor.forClass(Session.class);
        when(sessions.start(session.capture(), eq(c.familyId()),
                eq(NOW.plusSeconds(1800)), eq(CLIENT)))
                .thenReturn(tokens);

        assertThat(service.verifyOtp(c.id(), "1234", CLIENT)).isSameAs(tokens);

        assertThat(session.getValue().role()).isEqualTo(Role.CUSTOMER);
        assertThat(session.getValue().subjectName()).isEqualTo(CODE);
        assertThat(session.getValue().branchCode()).isNull();
        verify(challenges).clearWrong(CODE);
    }

    @Test
    void theSameCustomerAlwaysGetsTheSameSubjectId() {
        OtpChallenge c = challenge(NOW, false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(gateway.validate("09121234567", "otp-1", "1234")).thenReturn(true);
        when(challenges.markVerified(c.id())).thenReturn(true);
        var session = ArgumentCaptor.forClass(Session.class);

        service.verifyOtp(c.id(), "1234", CLIENT);
        service.verifyOtp(c.id(), "1234", CLIENT);

        verify(sessions, Mockito.times(2)).start(session.capture(), any(), any(), any());
        assertThat(session.getAllValues().get(0).subjectId()).isEqualTo(session.getAllValues().get(1).subjectId());
    }

    @Test
    void anUnknownCodeIdIsExpired() {
        UUID id = UUID.randomUUID();
        when(challenges.find(id)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.verifyOtp(id, "1234", CLIENT)).isInstanceOf(OtpExpiredException.class);
        verifyNoInteractions(gateway, sessions);
    }

    @Test
    void aCodeThatWasUsedIsExpired() {
        OtpChallenge c = challenge(NOW, true);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "1234", CLIENT)).isInstanceOf(OtpExpiredException.class);
        verifyNoInteractions(gateway, sessions);
    }

    @Test
    void aCodeOlderThanItsValidityIsExpiredAndTheSmsCentreIsNotAsked() {
        OtpChallenge c = challenge(NOW.minusSeconds(120), false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "1234", CLIENT)).isInstanceOf(OtpExpiredException.class);
        verifyNoInteractions(gateway, sessions);
        verify(challenges, never()).reserveAttempt(any(), any(), Mockito.anyInt()); // no attempt is used up
    }

    @Test
    void aCodeJustInsideItsValidityStillWorks() {
        OtpChallenge c = challenge(NOW.minusSeconds(119), false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(gateway.validate("09121234567", "otp-1", "1234")).thenReturn(true);
        when(challenges.markVerified(c.id())).thenReturn(true);

        service.verifyOtp(c.id(), "1234", CLIENT);

        verify(sessions).start(any(), any(), any(), any());
    }

    @Test
    void aLockedCustomerCannotCheckAnyCode() {
        OtpChallenge c = challenge(NOW, false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(challenges.reserveAttempt(CODE, NOW, 3)).thenReturn(false); // locked, or every attempt is in use

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "1234", CLIENT)).isInstanceOf(OtpLockedException.class);
        verifyNoInteractions(gateway, sessions);
    }

    @Test
    void anSmsCentreThatCannotBeReachedGivesTheAttemptBack() {
        OtpChallenge c = challenge(NOW, false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        var down = new TemporarilyUnavailableException("Notifier", null);
        when(gateway.validate("09121234567", "otp-1", "1234")).thenThrow(down);

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "1234", CLIENT)).isSameAs(down);

        verify(challenges).releaseAttempt(CODE);
        verify(challenges, never()).lockIfReached(any(), any(), Mockito.anyInt(), any());
        verifyNoInteractions(sessions);
    }

    @Test
    void aWrongCodeIsCountedAndTheCustomerMayTryAgain() {
        OtpChallenge c = challenge(NOW, false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(gateway.validate("09121234567", "otp-1", "0000")).thenReturn(false);
        when(challenges.lockIfReached(CODE, NOW, 3, Duration.ofMinutes(15))).thenReturn(false);

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "0000", CLIENT)).isInstanceOf(OtpWrongException.class);
        verify(challenges, never()).markVerified(any());
        verifyNoInteractions(sessions);
    }

    @Test
    void theWrongCodeThatReachesTheLimitLocksTheCustomer() {
        OtpChallenge c = challenge(NOW, false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(gateway.validate("09121234567", "otp-1", "0000")).thenReturn(false);
        when(challenges.lockIfReached(CODE, NOW, 3, Duration.ofMinutes(15))).thenReturn(true);

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "0000", CLIENT)).isInstanceOf(OtpLockedException.class);
    }

    @Test
    void aCodeUsedByAParallelRequestFirstIsExpired() {
        OtpChallenge c = challenge(NOW, false);
        when(challenges.find(c.id())).thenReturn(Optional.of(c));
        when(gateway.validate("09121234567", "otp-1", "1234")).thenReturn(true);
        when(challenges.markVerified(c.id())).thenReturn(false);

        assertThatThrownBy(() -> service.verifyOtp(c.id(), "1234", CLIENT)).isInstanceOf(OtpExpiredException.class);
        verifyNoInteractions(sessions);
        verify(challenges, never()).clearWrong(any());
        verify(challenges).releaseAttempt(CODE);
    }

    @Test
    void theRefusalsHaveTheRightStatusKinds() {
        assertThat(new CustomerMobileMissingException().kind()).isEqualTo(DomainException.Kind.FORBIDDEN);
        assertThat(new CustomerNotRegisteredException().kind()).isEqualTo(DomainException.Kind.FORBIDDEN);
        assertThat(new OtpExpiredException().kind()).isEqualTo(DomainException.Kind.BAD_REQUEST);
        assertThat(new OtpWrongException().kind()).isEqualTo(DomainException.Kind.BAD_REQUEST);
        assertThat(new OtpLockedException().kind()).isEqualTo(DomainException.Kind.FORBIDDEN);
    }
}
