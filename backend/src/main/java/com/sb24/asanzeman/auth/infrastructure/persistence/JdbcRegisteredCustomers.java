package com.sb24.asanzeman.auth.infrastructure.persistence;

import com.sb24.asanzeman.auth.domain.model.RegisteredCustomer;
import com.sb24.asanzeman.auth.domain.port.out.RegisteredCustomerPort;
import java.sql.Types;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * {@code AZS.request} read through plain JDBC (D72): the customer's newest request, in any status, gives their mobile.
 * Only a read: the request module owns the table, and it cannot be called from here, because it depends on this one.
 */
@Component
public class JdbcRegisteredCustomers implements RegisteredCustomerPort {

    static final String SELECT = "SELECT customer_code, customer_mobile FROM azs.request WHERE customer_code = :code"
            + " ORDER BY registered_at DESC FETCH FIRST 1 ROWS ONLY";

    private final JdbcClient jdbc;

    public JdbcRegisteredCustomers(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<RegisteredCustomer> find(String nationalCode) {
        return jdbc.sql(SELECT).param("code", nationalCode, Types.VARCHAR)
                .query((rs, row) -> new RegisteredCustomer(rs.getString("customer_code"),
                        rs.getString("customer_mobile")))
                .optional();
    }
}
