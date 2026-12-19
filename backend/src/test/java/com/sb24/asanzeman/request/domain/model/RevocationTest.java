package com.sb24.asanzeman.request.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sb24.asanzeman.shared.model.DomainException;
import com.sb24.asanzeman.shared.model.Rials;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** Revocation as a stage of the request (4.2, D73): asking for it, the branch's work on it, and where it ends. */
class RevocationTest {

    private static final Instant T0 = Instant.parse("2026-11-23T10:00:00Z");
    private static final Instant T1 = T0.plusSeconds(600);
    private static final BranchUser ALI = new BranchUser(UUID.randomUUID(), "ali.b", "0123", false);
    private static final BranchUser SARA = new BranchUser(UUID.randomUUID(), "sara.b", "0123", false);

    private static Request request(RequestStatus status) {
        return new Request(UUID.randomUUID(), RequestTest.CODE, status, UUID.randomUUID(), "0123",
                Rials.of(1000), LocalDate.of(2027, 1, 20), RequestTest.customer(LocalDate.of(1990, 5, 17), "ACTUAL"),
                List.of(new Companion("Sara", "0012345679", LocalDate.of(2016, 4, 1), "P1")), "Sky Travel", T0);
    }

    private static ReviewLock lockOf(BranchUser user) {
        return new ReviewLock(user.id(), user.name(), T0, T0);
    }

    // ---- asking for it --------------------------------------------------------------------------------------

    @Test
    void onlyAnIssuedGuaranteeIsRevokedAndItKeepsEverythingButItsStatus() {
        Request issued = request(RequestStatus.ISSUED);

        Request waiting = issued.revocationRequested();

        assertThat(issued.needsRevocation()).isTrue();
        assertThat(waiting.status()).isEqualTo(RequestStatus.REVOCATION_PENDING);
        assertThat(waiting).usingRecursiveComparison().ignoringFields("status").isEqualTo(issued);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, mode = EnumSource.Mode.EXCLUDE, names = "ISSUED")
    void nothingElseNeedsARevocation(RequestStatus status) {
        assertThat(request(status).needsRevocation()).isFalse();
    }

    @Test
    void whileTheBranchWorksOnTheRequestTheAgencyCannotAskForItsRevocation() {
        assertThatThrownBy(() -> request(RequestStatus.UNDER_ACTION).revocationRequested())
                .isInstanceOf(RevocationNotAvailableException.class);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REVOCATION_PENDING", "REVOCATION_UNDER_ACTION"})
    void aSecondRevocationWhileOneIsOpenIsRefused(RequestStatus status) {
        assertThatThrownBy(() -> request(status).revocationRequested())
                .isInstanceOf(RevocationAlreadyRequestedException.class);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REGISTERED_AT_AGENCY", "PENDING_BRANCH_REVIEW", "REJECTED",
            "CANCELLED", "REVOKED"})
    void beforeTheIssueAndAfterTheEndThereIsNothingToRevoke(RequestStatus status) {
        assertThatThrownBy(() -> request(status).revocationRequested())
                .isInstanceOf(RequestNotCancellableException.class);
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, names = {"REVOCATION_PENDING", "REVOCATION_UNDER_ACTION"})
    void theRevocationStageIsTheTwoRevocationStatuses(RequestStatus status) {
        assertThat(request(status).inRevocation()).isTrue();
    }

    @ParameterizedTest
    @EnumSource(value = RequestStatus.class, mode = EnumSource.Mode.EXCLUDE,
            names = {"REVOCATION_PENDING", "REVOCATION_UNDER_ACTION"})
    void everyOtherStatusIsOutsideTheRevocationStage(RequestStatus status) {
        assertThat(request(status).inRevocation()).isFalse();
    }

    // ---- the branch's work on it ----------------------------------------------------------------------------

    @Test
    void theBranchTakesTheRevocationAndRevokesTheGuaranteeTheLockClearedAtTheEnd() {
        var queued = new Review(request(RequestStatus.REVOCATION_PENDING), null, "0123");

        Review taken = queued.take(ALI, T0);
        Review revoked = taken.completeRevocation(ALI);

        assertThat(taken.request().status()).isEqualTo(RequestStatus.REVOCATION_UNDER_ACTION);
        assertThat(taken.lock().holderId()).isEqualTo(ALI.id());
        assertThat(revoked.request().status()).isEqualTo(RequestStatus.REVOKED);
        assertThat(revoked.lock()).isNull();
    }

    @Test
    void aRejectedRevocationIssuesTheGuaranteeAgainSoTheAgencyMayAskAgain() {
        var held = new Review(request(RequestStatus.REVOCATION_UNDER_ACTION), lockOf(ALI), "0123");

        Review rejected = held.reject(ALI);

        assertThat(rejected.request().status()).isEqualTo(RequestStatus.ISSUED);
        assertThat(rejected.lock()).isNull();
        assertThat(rejected.request().needsRevocation()).isTrue();
    }

    @Test
    void cancellingTheActionOrAnIdleReleasePutsTheRevocationBackInItsQueue() {
        var held = new Review(request(RequestStatus.REVOCATION_UNDER_ACTION), lockOf(ALI), "0123");

        assertThat(held.abandon(ALI).request().status()).isEqualTo(RequestStatus.REVOCATION_PENDING);
        assertThat(held.forceRelease().request().status()).isEqualTo(RequestStatus.REVOCATION_PENDING);
        assertThat(held.autoReleased(T0.plus(Duration.ofMinutes(60)), Duration.ofMinutes(60)))
                .hasValueSatisfying(r -> assertThat(r.request().status()).isEqualTo(RequestStatus.REVOCATION_PENDING));
    }

    @Test
    void aGuaranteeNumberIsNotEnteredOnARevocationNorARevocationConfirmedBeforeTheIssue() {
        var revocationInAction = new Review(request(RequestStatus.REVOCATION_UNDER_ACTION), lockOf(ALI), "0123");
        var issuanceInAction = new Review(request(RequestStatus.UNDER_ACTION), lockOf(ALI), "0123");

        assertThatThrownBy(() -> revocationInAction.issue(ALI)).isInstanceOf(RequestNotReviewableException.class)
                .hasMessageContaining("REVOCATION_UNDER_ACTION");
        assertThatThrownBy(() -> issuanceInAction.completeRevocation(ALI))
                .isInstanceOf(RequestNotReviewableException.class).hasMessageContaining("UNDER_ACTION");
    }

    @Test
    void confirmingARevocationNeedsItsHolderAndTheRightStatus() {
        var queued = new Review(request(RequestStatus.REVOCATION_PENDING), lockOf(ALI), "0123");
        var inAction = new Review(request(RequestStatus.REVOCATION_UNDER_ACTION), lockOf(ALI), "0123");

        assertThatThrownBy(() -> queued.completeRevocation(ALI)).isInstanceOf(RequestNotReviewableException.class);
        assertThatThrownBy(() -> inAction.completeRevocation(SARA))
                .isInstanceOf(RequestLockedByOtherException.class);
    }

    @Test
    void theDuplicateRefusalIsAConflict() {
        assertThat(new RevocationAlreadyRequestedException().kind()).isEqualTo(DomainException.Kind.CONFLICT);
    }
}
