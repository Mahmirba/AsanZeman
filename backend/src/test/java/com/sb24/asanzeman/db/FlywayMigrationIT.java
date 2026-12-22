package com.sb24.asanzeman.db;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.support.OracleTestContainer;
import com.sb24.asanzeman.support.TestKeys;
import java.util.Arrays;
import javax.sql.DataSource;
import org.assertj.core.api.Assertions;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;

/**
 * Runs every Flyway migration against an empty Oracle (D20) and checks the baseline tables exist
 * with the rules the plan promises. Runs only with {@code -Dintegration=true}.
 */
@SpringBootTest
@TestPropertySource(locations = "classpath:application-test.properties")
class FlywayMigrationIT {

    @DynamicPropertySource
    static void oracle(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", OracleTestContainer::jdbcUrl);
        registry.add("spring.datasource.username", () -> "asanzeman");
        registry.add("azs.db.schema", () -> "ASANZEMAN");
        registry.add("spring.datasource.password", () -> "test");
        TestKeys.register(registry);
    }

    @Autowired
    Flyway flyway;

    @Autowired
    DataSource dataSource;

    @Test
    void allMigrationsAppliedInOrder() {
        var info = flyway.info();
        assertThat(info.pending()).isEmpty();
        assertThat(info.applied()).extracting(m -> m.getVersion().toString()).isNotEmpty().isSorted();
        assertThat(flyway.validateWithResult().validationSuccessful).isTrue();
    }

    @Test
    void theWholeSchemaIsTheOneMigrationV001() {
        // D62: until the first deployment that keeps data, a schema change edits V001__schema.sql; no V002 is added
        assertThat(Arrays.stream(flyway.info().all()).map(m -> m.getScript()).filter(s -> s.endsWith(".sql")))
                .containsExactly("V001__schema.sql");
    }

    @Test
    void referenceTablesExistWithTheirConstraints() {
        var jdbc = new JdbcTemplate(dataSource);
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_tables WHERE owner = 'ASANZEMAN' AND table_name IN "
                + "('BRANCH','AGENCY','REJECTION_REASON','SCHEDULER_LOCK','TRACKING_COUNTER')")).isEqualTo(5);
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_tables WHERE owner = 'ASANZEMAN' AND table_name = 'AUDIT_LOG'")).isEqualTo(1);
        // branch.parent_branch is a self-reference (D32)
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_constraints WHERE owner = 'ASANZEMAN' "
                + "AND constraint_name = 'FK_BRANCH_PARENT' AND constraint_type = 'R'")).isEqualTo(1);
        // nothing is partitioned (D43)
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_part_tables WHERE owner = 'ASANZEMAN'")).isZero();
    }

    @Test
    void authTablesExistAndTheRefreshTokenHashIsUnique() {
        var jdbc = new JdbcTemplate(dataSource);
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_tables WHERE owner = 'ASANZEMAN' AND table_name IN "
                + "('APP_USER','REFRESH_TOKENS','JWT_BLACKLIST','YAGHUT_SESSION')")).isEqualTo(4);
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_tables WHERE owner = 'ASANZEMAN' AND table_name IN "
                + "('REQUEST','REQUEST_COMPANION')")).isEqualTo(2);
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_tables WHERE owner = 'ASANZEMAN' AND table_name = 'OUTBOX_MESSAGE'"))
                .isEqualTo(1);
        assertThat(count(jdbc, "SELECT COUNT(*) FROM all_constraints WHERE owner = 'ASANZEMAN' "
                + "AND constraint_name IN ('UX_REFRESH_TOKENS_HASH','UX_APP_USER_ACCOUNT_NAME','CK_APP_USER_ROLE')"))
                .isEqualTo(3);
    }

    @Test
    void agencyCodeMustBeFourDigitsAndCifUnique() {
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("INSERT INTO agency (cif, code, name) VALUES ('9001', '1234', 'Test Agency')");
        Assertions.assertThatThrownBy(() ->
                jdbc.update("INSERT INTO agency (cif, code, name) VALUES ('9002', '12A4', 'Bad code')"))
                .hasMessageContaining("CK_AGENCY_CODE_DIGITS");
        Assertions.assertThatThrownBy(() ->
                jdbc.update("INSERT INTO agency (cif, code, name) VALUES ('9001', '5678', 'Dup cif')"))
                .hasMessageContaining("UX_AGENCY_CIF");
        jdbc.update("DELETE FROM agency WHERE cif = '9001'");
    }

    private static int count(JdbcTemplate jdbc, String sql) {
        Integer n = jdbc.queryForObject(sql, Integer.class);
        return n == null ? 0 : n;
    }
}
