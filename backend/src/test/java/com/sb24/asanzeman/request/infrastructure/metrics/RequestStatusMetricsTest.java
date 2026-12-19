package com.sb24.asanzeman.request.infrastructure.metrics;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.shared.persistence.RawUuid;
import com.sb24.asanzeman.support.H2Auth;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.sql.Types;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

class RequestStatusMetricsTest {

    private final JdbcClient jdbc = H2Auth.newDatabase();
    private final SimpleMeterRegistry registry = new SimpleMeterRegistry();

    private final UUID agency = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        jdbc.sql("INSERT INTO azs.agency (id, cif, code, name) VALUES (:id, '9001', '0042', 'Sky')")
                .param("id", RawUuid.toBytes(agency), Types.VARBINARY).update();
        jdbc.sql("INSERT INTO azs.branch (branch_code, name, parent_branch, last_synced_at) "
                + "VALUES ('0123', 'Valiasr', '0123', CURRENT_TIMESTAMP)").update();
    }

    private void insert(String status, String code) {
        jdbc.sql("INSERT INTO azs.request (id, tracking_code, status, agency_id, branch_code, "
                + "amount, due_date, customer_code, registered_by, registered_at) VALUES (:id, :code, :status, "
                + ":agency, '0123', 1000, CURRENT_DATE, '1000000011', 'x', CURRENT_TIMESTAMP)")
                .param("id", RawUuid.toBytes(UUID.randomUUID()), Types.VARBINARY).param("code", code)
                .param("status", status).param("agency", RawUuid.toBytes(agency), Types.VARBINARY).update();
    }

    private double gauge(RequestStatus status) {
        return registry.get("azs.requests").tag("status", status.name()).gauge().value();
    }

    @Test
    void everyStatusHasAGaugeWithItsCount() {
        insert("ISSUED", "c1");
        insert("ISSUED", "c2");
        insert("REJECTED", "c3");
        insert("REVOCATION_UNDER_ACTION", "c4");

        new RequestStatusMetrics(jdbc).bindTo(registry);

        assertThat(gauge(RequestStatus.ISSUED)).isEqualTo(2.0);
        assertThat(gauge(RequestStatus.REJECTED)).isEqualTo(1.0);
        assertThat(gauge(RequestStatus.REVOCATION_UNDER_ACTION)).isEqualTo(1.0);
        assertThat(gauge(RequestStatus.CANCELLED)).isZero();
        assertThat(registry.find("azs.requests").gauges()).hasSize(RequestStatus.values().length);
    }

    @Test
    void theCountsAreKeptForAWhileSoOneScrapeIsOneQuery() {
        insert("ISSUED", "c1");
        new RequestStatusMetrics(jdbc).bindTo(registry);
        assertThat(gauge(RequestStatus.ISSUED)).isEqualTo(1.0);

        insert("ISSUED", "c2");

        assertThat(gauge(RequestStatus.ISSUED)).isEqualTo(1.0); // still the cached answer
    }
}