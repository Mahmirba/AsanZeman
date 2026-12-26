package com.sb24.asanzeman.auth.infrastructure.persistence;

import com.sb24.asanzeman.auth.domain.model.YaghutUserSession;
import com.sb24.asanzeman.auth.domain.port.out.YaghutSessionStorePort;
import com.sb24.asanzeman.shared.persistence.DbTime;
import com.sb24.asanzeman.shared.persistence.RawUuid;
import java.sql.Types;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * {@code yaghut_session}: the user's own Yaghut {@code JSESSIONID}, one row per Asan Zeman session. {@code created_at}
 * is written here in UTC like {@code expires_at}; the column default is the database server's local time, which would
 * keep a session without an end time hours longer on a server east of UTC.
 */
@Component
public class JdbcYaghutSessionStore implements YaghutSessionStorePort {

    static final String INSERT = """
            INSERT INTO yaghut_session (family_id, jsession_id, expires_at, created_at)
            VALUES (:familyId, :jsessionId, :expiresAt, :createdAt)
            """;

    private final JdbcClient jdbc;
    private final Clock clock;

    public JdbcYaghutSessionStore(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public void save(UUID familyId, String jsessionId, Instant expiresAt) {
        jdbc.sql(INSERT)
                .param("familyId", RawUuid.toBytes(familyId), Types.VARBINARY)
                .param("jsessionId", jsessionId, Types.VARCHAR)
                .param("expiresAt", DbTime.toDb(expiresAt), Types.TIMESTAMP)
                .param("createdAt", DbTime.toDb(clock.instant()), Types.TIMESTAMP)
                .update();
    }

    @Override
    public Optional<YaghutUserSession> find(UUID familyId) {
        return jdbc.sql("SELECT jsession_id, expires_at FROM yaghut_session WHERE family_id = :familyId")
                .param("familyId", RawUuid.toBytes(familyId), Types.VARBINARY)
                .query((rs, row) -> new YaghutUserSession(rs.getString("jsession_id"),
                        DbTime.fromDb(rs.getObject("expires_at", LocalDateTime.class))))
                .optional();
    }

    @Override
    public int deleteExpiredBefore(Instant before) {
        return jdbc.sql("DELETE FROM yaghut_session WHERE COALESCE(expires_at, created_at) < :before")
                .param("before", DbTime.toDb(before), Types.TIMESTAMP).update();
    }

    @Override
    public void delete(UUID familyId) {
        jdbc.sql("DELETE FROM yaghut_session WHERE family_id = :familyId")
                .param("familyId", RawUuid.toBytes(familyId), Types.VARBINARY).update();
    }
}
