package com.sb24.asanzeman.auth.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.auth.domain.model.RegisteredCustomer;
import com.sb24.asanzeman.shared.persistence.RawUuid;
import com.sb24.asanzeman.support.H2Auth;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

class JdbcRegisteredCustomersTest {

    private static final String CODE = "1000000011";

    private final JdbcClient jdbc = H2Auth.newDatabase();
    private final JdbcRegisteredCustomers customers = new JdbcRegisteredCustomers(jdbc);
    private final UUID agency = UUID.randomUUID();
    private int counter;

    @BeforeEach
    void setUp() {
        jdbc.sql("INSERT INTO azs.agency (id, cif, code, name, active) VALUES (:id, '9001', '0042', 'Sky', 1)")
                .param("id", RawUuid.toBytes(agency), Types.VARBINARY).update();
        jdbc.sql("INSERT INTO azs.branch (branch_code, name, parent_branch, last_synced_at)"
                + " VALUES ('0123', 'Valiasr', '0123', CURRENT_TIMESTAMP)").update();
    }

    private void request(String code, String mobile, String status, Instant registeredAt) {
        jdbc.sql("INSERT INTO azs.request (id, tracking_code, request_type, status, agency_id, branch_code, amount,"
                        + " due_date, customer_code, customer_mobile, registered_by, registered_at)"
                        + " VALUES (:id, :tracking, 'ISSUANCE', :status, :agency, '0123', 1000, DATE '2027-03-01',"
                        + " :code, :mobile, 'agency1', :at)")
                .param("id", RawUuid.toBytes(UUID.randomUUID()), Types.VARBINARY)
                .param("tracking", "01230042050922000" + (++counter))
                .param("status", status)
                .param("agency", RawUuid.toBytes(agency), Types.VARBINARY)
                .param("code", code).param("mobile", mobile, Types.VARCHAR)
                .param("at", Timestamp.from(registeredAt)).update();
    }

    @Test
    void theMobileComesFromTheNewestRequestInAnyStatus() {
        request(CODE, "09120000001", "ISSUED", Instant.parse("2026-11-01T10:00:00Z"));
        request(CODE, "09120000002", "REJECTED", Instant.parse("2026-12-01T10:00:00Z"));
        request("1000000028", "09120000003", "REGISTERED_AT_AGENCY", Instant.parse("2026-12-10T10:00:00Z"));

        assertThat(customers.find(CODE)).contains(new RegisteredCustomer(CODE, "09120000002"));
    }

    @Test
    void aRequestWithoutAMobileStillMakesTheCustomerRegistered() {
        request(CODE, null, "CANCELLED", Instant.parse("2026-12-01T10:00:00Z"));

        assertThat(customers.find(CODE)).contains(new RegisteredCustomer(CODE, null));
    }

    @Test
    void aNationalCodeWithoutARequestIsNotRegistered() {
        assertThat(customers.find(CODE)).isEmpty();
    }
}
