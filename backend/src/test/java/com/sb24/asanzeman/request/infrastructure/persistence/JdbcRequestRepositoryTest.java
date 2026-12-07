package com.sb24.asanzeman.request.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sb24.asanzeman.request.domain.model.Companion;
import com.sb24.asanzeman.request.domain.model.LastInquiry;
import com.sb24.asanzeman.request.domain.model.Request;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.request.domain.model.TrackingCode;
import com.sb24.asanzeman.shared.model.JalaliDate;
import com.sb24.asanzeman.shared.model.Rials;
import com.sb24.asanzeman.shared.persistence.DbTime;
import com.sb24.asanzeman.shared.persistence.RawUuid;
import com.sb24.asanzeman.support.H2Auth;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Real SQL on in-memory H2. */
class JdbcRequestRepositoryTest {

    private static final Instant NOW = Instant.parse("2026-11-21T10:00:00Z");
    private static final String NATIONAL_CODE = "0012345679";

    private final JdbcClient jdbc = H2Auth.newDatabase();
    private final JdbcRequestRepository repository = new JdbcRequestRepository(jdbc);
    private final UUID agency = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        jdbc.sql("INSERT INTO azs.agency (id, cif, code, name) VALUES (:id, '9001', '0042', 'Sky')")
                .param("id", RawUuid.toBytes(agency), Types.VARBINARY).update();
        jdbc.sql("""
                INSERT INTO azs.branch (branch_code, name, parent_branch, last_synced_at)
                VALUES ('0123', 'Main', '0123', CURRENT_TIMESTAMP)""").update();
    }

    private Request request(int counter, List<Companion> companions) {
        return RequestRepositoryFixtures.request(agency, TrackingCode.of("0123", "0042", JalaliDate.of(1405, 8, 30),
                counter), companions, NOW);
    }

    @Test
    void aStoredRequestIsReadBackWithEveryField() {
        Request saved = request(1, List.of(
                new Companion("Sara Rezaei", NATIONAL_CODE, LocalDate.of(2015, 1, 1), "P1"),
                new Companion("Omid Rezaei", NATIONAL_CODE, LocalDate.of(2017, 2, 3), "P2")));

        repository.insert(saved);

        assertThat(repository.findById(saved.id())).contains(saved);
    }

    @Test
    void companionsKeepTheirOrder() {
        var a = new Companion("A", NATIONAL_CODE, LocalDate.of(2015, 1, 1), "P1");
        var b = new Companion("B", NATIONAL_CODE, LocalDate.of(2016, 1, 1), "P2");
        var c = new Companion("C", NATIONAL_CODE, LocalDate.of(2017, 1, 1), "P3");
        Request saved = request(1, List.of(c, a, b));

        repository.insert(saved);

        assertThat(repository.findById(saved.id()).orElseThrow().companions()).containsExactly(c, a, b);
    }

    @Test
    void aRequestWithoutCompanionsAndOptionalDetailsRoundTrips() {
        Request saved = RequestRepositoryFixtures.bare(agency, request(2, List.of()).trackingCode(), NOW);

        repository.insert(saved);

        assertThat(repository.findById(saved.id())).contains(saved);
    }

    @Test
    void anUnknownIdIsEmpty() {
        assertThat(repository.findById(UUID.randomUUID())).isEmpty();
    }

    @Test
    void aTrackingCodeIsUnique() {
        repository.insert(request(1, List.of()));

        assertThatThrownBy(() -> repository.insert(request(1, List.of())))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void theAmountKeepsAllSixteenDigits() {
        Request big = RequestRepositoryFixtures.withAmount(request(3, List.of()), Rials.of(Request.MAX_AMOUNT));

        repository.insert(big);

        assertThat(repository.findById(big.id()).orElseThrow().amount()).isEqualTo(Rials.of(Request.MAX_AMOUNT));
    }

    @Test
    void aRequestInsideTheWindowIsFoundForTheSameAgencyAndCustomer() {
        repository.insert(request(4, List.of()));
        Instant since = NOW.minusSeconds(10);

        assertThat(repository.existsSince(agency, "1000000011", since)).isTrue();
        assertThat(repository.existsSince(agency, "1000000011", NOW)).isTrue();
    }

    @Test
    void onlyIssuanceRequestsStillAtTheAgencyStepAndOldEnoughAreIncomplete() {
        var old = request(7, List.of());
        var waiting = request(8, List.of());
        repository.insert(old);
        repository.insert(waiting);
        repository.updateStatus(waiting.id(), RequestStatus.PENDING_BRANCH_REVIEW, NOW);

        assertThat(repository.incompleteSince(NOW)).containsExactly(old.id());
        assertThat(repository.incompleteSince(NOW.minusSeconds(1))).isEmpty();
    }

    @Test
    void aRequestBeforeTheWindowIsNotFound() {
        repository.insert(request(5, List.of()));

        assertThat(repository.existsSince(agency, "1000000011", NOW.plusSeconds(1))).isFalse();
    }

    @Test
    void anotherCustomerOrAnotherAgencyDoesNotCount() {
        repository.insert(request(6, List.of()));
        Instant since = NOW.minusSeconds(10);

        assertThat(repository.existsSince(agency, "1000000028", since)).isFalse();
        assertThat(repository.existsSince(UUID.randomUUID(), "1000000011", since)).isFalse();
    }

    @Test
    void theRowLockReadsTheRequestAndTheStatusCanBeChanged() {
        Request saved = request(7, List.of());
        repository.insert(saved);

        assertThat(repository.findByIdForUpdate(saved.id())).contains(saved);
        repository.updateStatus(saved.id(), RequestStatus.CANCELLED,
                NOW.plusSeconds(5));

        assertThat(repository.findById(saved.id()).orElseThrow().status())
                .isEqualTo(RequestStatus.CANCELLED);
        assertThat(jdbc.sql("SELECT version FROM azs.request WHERE tracking_code = :c")
                .param("c", saved.trackingCode().value()).query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void theFirstSendToTheBranchIsTheCompletionTimeAndALaterOneKeepsIt() {
        Request saved = request(8, List.of());
        repository.insert(saved);

        repository.updateStatus(saved.id(), RequestStatus.PENDING_BRANCH_REVIEW, NOW.plusSeconds(60));
        repository.updateStatus(saved.id(), RequestStatus.PENDING_BRANCH_REVIEW, NOW.plusSeconds(120));
        repository.updateStatus(saved.id(), RequestStatus.CANCELLED, NOW.plusSeconds(180));

        assertThat(column(saved, "submitted_at", LocalDateTime.class)).isEqualTo(DbTime.toDb(NOW.plusSeconds(60)));
    }

    @Test
    void anotherStatusLeavesTheCompletionTimeEmpty() {
        Request saved = request(9, List.of());
        repository.insert(saved);

        repository.updateStatus(saved.id(), RequestStatus.REJECTED, NOW.plusSeconds(60));

        assertThat(column(saved, "submitted_at", LocalDateTime.class)).isNull();
    }

    @Test
    void theLastInquiryIsRecordedAndReplacedByTheNextRun() {
        Request saved = request(10, List.of());
        repository.insert(saved);

        repository.recordLastInquiry(saved.id(), LastInquiry.BLOCKED);
        assertThat(column(saved, "last_inquiry", String.class)).isEqualTo("BLOCKED");
        repository.recordLastInquiry(saved.id(), LastInquiry.PASSED);
        assertThat(column(saved, "last_inquiry", String.class)).isEqualTo("PASSED");
    }

    private <T> T column(Request request, String column, Class<T> type) {
        return jdbc.sql("SELECT " + column + " FROM azs.request WHERE id = :id")
                .param("id", RawUuid.toBytes(request.id()), Types.VARBINARY).query(type).optional().orElse(null);
    }

    @Test
    void anUnknownRequestHasNoRowToLock() {
        assertThat(repository.findByIdForUpdate(UUID.randomUUID())).isEmpty();
    }
}
