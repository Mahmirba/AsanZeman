package com.sb24.asanzeman.request.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.sb24.asanzeman.request.domain.model.AgencyAction;
import com.sb24.asanzeman.request.domain.model.AgencyInfo;
import com.sb24.asanzeman.request.domain.model.AgencyNotActiveException;
import com.sb24.asanzeman.request.domain.model.CancelOutcome;
import com.sb24.asanzeman.request.domain.model.Request;
import com.sb24.asanzeman.request.domain.model.RequestActionChangedException;
import com.sb24.asanzeman.request.domain.model.RequestBusyException;
import com.sb24.asanzeman.request.domain.model.RequestNotCancellableException;
import com.sb24.asanzeman.request.domain.model.RequestNotFoundException;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.request.domain.model.RequestTest;
import com.sb24.asanzeman.request.domain.model.Review;
import com.sb24.asanzeman.request.domain.model.ReviewLock;
import com.sb24.asanzeman.request.domain.model.RevocationAlreadyRequestedException;
import com.sb24.asanzeman.request.domain.model.RevocationNotAvailableException;
import com.sb24.asanzeman.request.domain.port.in.CancelRequestCommand;
import com.sb24.asanzeman.request.domain.port.in.CancelRequestResult;
import com.sb24.asanzeman.request.domain.port.out.AgencyRegistryPort;
import com.sb24.asanzeman.request.domain.port.out.CustomerNotifierPort;
import com.sb24.asanzeman.request.domain.port.out.ReviewRepositoryPort;
import com.sb24.asanzeman.shared.audit.domain.model.AuditEntry;
import com.sb24.asanzeman.shared.audit.domain.port.in.RecordAuditUseCase;
import com.sb24.asanzeman.shared.model.Rials;
import com.sb24.asanzeman.support.MutableClock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.annotation.Transactional;

@ExtendWith(MockitoExtension.class)
class CancelRequestServiceTest {

    // 2026-11-21 10:00 UTC is 13:30 in Tehran: 1405/08/30
    private static final Instant NOW = Instant.parse("2026-11-21T10:00:00Z");
    private static final UUID AGENCY = UUID.randomUUID();

    @Mock
    private ReviewRepositoryPort reviews;
    @Mock
    private AgencyRegistryPort agencies;
    @Mock
    private CustomerNotifierPort notifier;
    @Mock
    private RecordAuditUseCase audit;

    private CancelRequestService service;

    @BeforeEach
    void setUp() {
        service = new CancelRequestService(reviews, agencies, notifier, audit, new MutableClock(NOW));
    }

    private static Request request(UUID agency, RequestStatus status) {
        return new Request(UUID.randomUUID(), RequestTest.CODE, status, agency, "0123",
                Rials.of(1000), LocalDate.of(2027, 1, 20), RequestTest.customer(LocalDate.of(1990, 5, 17), "ACTUAL"),
                List.of(), "Sky Travel", NOW);
    }

    private static CancelRequestCommand command(Request request) {
        return command(request, request.status() == RequestStatus.ISSUED ? AgencyAction.REVOKE : AgencyAction.CANCEL);
    }

    private static CancelRequestCommand command(Request request, AgencyAction action) {
        return new CancelRequestCommand(AGENCY, "Sky Travel", request.id(), action, "10.0.0.5", "Firefox");
    }

    private Review found(Request request, ReviewLock lock) {
        var review = new Review(request, lock, "0123");
        when(reviews.findForUpdate(request.id())).thenReturn(Optional.of(review));
        return review;
    }

    // ---- not taken yet: «انصراف» (D66) ------------------------------------------------------------------------

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REGISTERED_AT_AGENCY", "PENDING_BRANCH_REVIEW"})
    void withdrawsARequestBeforeTheBranchStartedTellsTheCustomerAndAudits(RequestStatus status) {
        Request request = request(AGENCY, status);
        found(request, null);

        CancelRequestResult result = service.cancel(command(request));

        assertThat(result).isEqualTo(new CancelRequestResult(request.id(), CancelOutcome.CANCELLED,
                RequestStatus.CANCELLED));
        InOrder order = Mockito.inOrder(reviews, notifier, audit);
        order.verify(reviews).findForUpdate(request.id());
        order.verify(reviews).save(request.id(), RequestStatus.CANCELLED, null, NOW);
        order.verify(notifier).requestCancelled(request.id(), "09121234567", "Sky Travel", "1405/08/30");
        ArgumentCaptor<AuditEntry> entry = ArgumentCaptor.forClass(AuditEntry.class);
        order.verify(audit).record(entry.capture());
        assertThat(entry.getValue()).extracting(AuditEntry::userId, AuditEntry::userRole, AuditEntry::entityType,
                AuditEntry::entityId, AuditEntry::action, AuditEntry::oldValue, AuditEntry::newValue,
                AuditEntry::ipAddress, AuditEntry::userAgent).containsExactly(AGENCY, "AGENCY", "REQUEST",
                request.id(), "CANCEL", status.name(), "CANCELLED", "10.0.0.5", "Firefox");
        verify(reviews, never()).recordRevocationRequest(any(), any(), any());
    }

    @Test
    void anotherAgencysRequestLooksLikeNoRequestAtAll() {
        Request request = request(UUID.randomUUID(), RequestStatus.REGISTERED_AT_AGENCY);
        found(request, null);

        assertThatThrownBy(() -> service.cancel(command(request))).isInstanceOf(RequestNotFoundException.class);
        verifyNoInteractions(notifier, audit);
        verify(reviews, never()).save(any(), any(), any(), any());
    }

    @Test
    void anUnknownRequestIsNotFound() {
        UUID id = UUID.randomUUID();
        when(reviews.findForUpdate(id)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.cancel(new CancelRequestCommand(AGENCY, "Sky", id, AgencyAction.CANCEL, null, null)))
                .isInstanceOf(RequestNotFoundException.class);
    }

    @Test
    void aRowAnotherUserHoldsIsABusyConflict() {
        UUID id = UUID.randomUUID();
        doThrow(new RequestBusyException()).when(reviews).findForUpdate(id);

        assertThatThrownBy(() -> service.cancel(new CancelRequestCommand(AGENCY, "Sky", id, AgencyAction.CANCEL, null, null)))
                .isInstanceOf(RequestBusyException.class);
        verifyNoInteractions(notifier, audit);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REJECTED", "CANCELLED", "REVOKED"})
    void aFinishedRequestHasNothingToCancel(RequestStatus status) {
        Request request = request(AGENCY, status);
        found(request, null);

        assertThatThrownBy(() -> service.cancel(command(request)))
                .isInstanceOf(RequestNotCancellableException.class);
        verifyNoInteractions(notifier, audit);
        verify(reviews, never()).save(any(), any(), any(), any());
    }

    @Test
    void whileTheBranchWorksOnTheRequestTheAgencyCanDoNothing() {
        Request request = request(AGENCY, RequestStatus.UNDER_ACTION);
        found(request, new ReviewLock(UUID.randomUUID(), "ali.b", NOW.minusSeconds(3600), NOW.minusSeconds(60)));

        // D73: neither a withdrawal nor a revocation until the branch user finishes
        assertThatThrownBy(() -> service.cancel(command(request)))
                .isInstanceOf(RevocationNotAvailableException.class);
        verify(reviews, never()).save(any(), any(), any(), any());
        verifyNoInteractions(notifier, audit, agencies);
    }

    // ---- issued: «ثبت درخواست ابطال» (D73) --------------------------------------------------------------------

    private void agencyIsActive() {
        when(agencies.find(AGENCY)).thenReturn(Optional.of(new AgencyInfo(AGENCY, "0042", "Sky Travel", true)));
    }

    @Test
    void anIssuedRequestWaitsForItsRevocationInTheBranchQueueUnderItsOwnCode() {
        Request request = request(AGENCY, RequestStatus.ISSUED);
        found(request, null);
        agencyIsActive();

        CancelRequestResult result = service.cancel(command(request));

        assertThat(result).isEqualTo(new CancelRequestResult(request.id(), CancelOutcome.REVOCATION_REQUESTED,
                RequestStatus.REVOCATION_PENDING));
        InOrder order = Mockito.inOrder(reviews, audit);
        order.verify(reviews).save(request.id(), RequestStatus.REVOCATION_PENDING, null, NOW);
        order.verify(reviews).recordRevocationRequest(request.id(), "Sky Travel", NOW);
        var entry = ArgumentCaptor.forClass(AuditEntry.class);
        order.verify(audit).record(entry.capture());
        assertThat(entry.getValue()).extracting(AuditEntry::action, AuditEntry::entityId, AuditEntry::userRole,
                AuditEntry::oldValue, AuditEntry::newValue, AuditEntry::reason).containsExactly("REQUEST_REVOCATION",
                request.id(), "AGENCY", "ISSUED", "REVOCATION_PENDING", null);
        verifyNoInteractions(notifier);
    }

    @Test
    void theAuditNamesThePersonWhoActedForTheAgencyWhileTheSmsKeepsTheAgencyName() {
        Request cancelled = request(AGENCY, RequestStatus.REGISTERED_AT_AGENCY);
        Request issued = request(AGENCY, RequestStatus.ISSUED);
        found(cancelled, null);
        found(issued, null);
        agencyIsActive();

        service.cancel(new CancelRequestCommand(AGENCY, "Sky Travel", cancelled.id(), AgencyAction.CANCEL, "10.0.0.5", "Firefox",
                "ali.sky"));
        service.cancel(new CancelRequestCommand(AGENCY, "Sky Travel", issued.id(), AgencyAction.REVOKE, "10.0.0.5", "Firefox",
                "ali.sky"));

        verify(notifier).requestCancelled(cancelled.id(), "09121234567", "Sky Travel", "1405/08/30");
        var entries = ArgumentCaptor.forClass(AuditEntry.class);
        verify(audit, Mockito.times(2)).record(entries.capture());
        assertThat(entries.getAllValues()).extracting(AuditEntry::userName).containsExactly("ali.sky", "ali.sky");
        verify(reviews).recordRevocationRequest(issued.id(), "ali.sky", NOW);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REVOCATION_PENDING", "REVOCATION_UNDER_ACTION"})
    void aSecondRevocationWhileOneIsOpenIsRefused(RequestStatus status) {
        Request request = request(AGENCY, status);
        found(request, null);

        assertThatThrownBy(() -> service.cancel(command(request)))
                .isInstanceOf(RevocationAlreadyRequestedException.class);
        verify(reviews, never()).save(any(), any(), any(), any());
        verifyNoInteractions(audit);
    }

    @Test
    void anAgencyThatIsNoLongerActiveCannotRequestARevocation() {
        Request request = request(AGENCY, RequestStatus.ISSUED);
        found(request, null);
        when(agencies.find(AGENCY)).thenReturn(Optional.of(new AgencyInfo(AGENCY, "0042", "Sky Travel", false)));

        assertThatThrownBy(() -> service.cancel(command(request))).isInstanceOf(AgencyNotActiveException.class);
        verify(reviews, never()).save(any(), any(), any(), any());
        verify(reviews, never()).recordRevocationRequest(any(), any(), any());
    }

    // ---- D86: the action the agency confirmed ----------------------------------------------------------------

    @Test
    void aWithdrawalConfirmedBeforeTheBranchIssuedTheGuaranteeDoesNotBecomeARevocation() {
        Request request = request(AGENCY, RequestStatus.ISSUED);
        found(request, null);

        assertThatThrownBy(() -> service.cancel(command(request, AgencyAction.CANCEL)))
                .isInstanceOf(RequestActionChangedException.class)
                .extracting("code").isEqualTo("request.action-changed");
        verify(reviews, never()).save(any(), any(), any(), any());
        verify(reviews, never()).recordRevocationRequest(any(), any(), any());
        verifyNoInteractions(notifier, audit, agencies);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REGISTERED_AT_AGENCY", "PENDING_BRANCH_REVIEW"})
    void aRevocationOfARequestThatIsNotIssuedDoesNotBecomeAWithdrawal(RequestStatus status) {
        Request request = request(AGENCY, status);
        found(request, null);

        assertThatThrownBy(() -> service.cancel(command(request, AgencyAction.REVOKE)))
                .isInstanceOf(RequestActionChangedException.class);
        verify(reviews, never()).save(any(), any(), any(), any());
        verifyNoInteractions(notifier, audit, agencies);
    }

    @ParameterizedTest
    @EnumSource(AgencyAction.class)
    void theOtherRefusalsAreTheSameWhicheverActionWasConfirmed(AgencyAction action) {
        Request underAction = request(AGENCY, RequestStatus.UNDER_ACTION);
        Request revocationOpen = request(AGENCY, RequestStatus.REVOCATION_PENDING);
        Request finished = request(AGENCY, RequestStatus.REVOKED);
        found(underAction, null);
        found(revocationOpen, null);
        found(finished, null);

        assertThatThrownBy(() -> service.cancel(command(underAction, action)))
                .isInstanceOf(RevocationNotAvailableException.class);
        assertThatThrownBy(() -> service.cancel(command(revocationOpen, action)))
                .isInstanceOf(RevocationAlreadyRequestedException.class);
        assertThatThrownBy(() -> service.cancel(command(finished, action)))
                .isInstanceOf(RequestNotCancellableException.class);
        verify(reviews, never()).save(any(), any(), any(), any());
        verifyNoInteractions(notifier, audit);
    }

    @Test
    void aCommandAlwaysNamesTheConfirmedAction() {
        assertThatThrownBy(() -> new CancelRequestCommand(AGENCY, "Sky", UUID.randomUUID(), null, null, null))
                .isInstanceOf(NullPointerException.class);
    }

    @Test
    void theWholeActionIsOneTransaction() {
        assertThat(CancelRequestService.class.getAnnotation(Transactional.class)).isNotNull();
    }
}
