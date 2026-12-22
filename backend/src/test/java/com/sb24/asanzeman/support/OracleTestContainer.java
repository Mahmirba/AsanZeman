package com.sb24.asanzeman.support;

import java.time.Duration;
import org.testcontainers.oracle.OracleContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

/**
 * One Oracle Free container shared by all integration tests (*IT), started once per JVM.
 * The schema owner ASANZEMAN, with only the rights the bank gives it (D75), is created by
 * {@code db/oracle-test-users.sql}, which the image runs as SYSDBA before the first connection. The image's own
 * application user is not used.
 */
public final class OracleTestContainer {

    private static final DockerImageName IMAGE = DockerImageName.parse("gvenzl/oracle-free:23-slim-faststart");

    public static final OracleContainer ORACLE = new OracleContainer(IMAGE)
            .withUsername("tc_unused")
            .withPassword("test")
            .withCopyFileToContainer(MountableFile.forClasspathResource("db/oracle-test-users.sql"),
                    "/container-entrypoint-initdb.d/01_users.sql")
            .withStartupTimeout(Duration.ofMinutes(5))
            .withReuse(true);

    static {
        ORACLE.start();
    }

    private OracleTestContainer() {
    }

    public static String jdbcUrl() {
        return ORACLE.getJdbcUrl();
    }
}
