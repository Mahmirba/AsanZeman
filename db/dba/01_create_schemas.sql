-- OPTIONAL (D75): only where the DBA can create a separate schema and runtime account. In the bank there is one account,
-- ASANZEMAN, that owns the schema; the application connects as it with azs.db.schema=ASANZEMAN and this script is not run.
-- Run ONCE by the DBA as a privileged user, before the application starts. Not managed by Flyway.
-- Creates the single schema AZS (D56), the application user AZS_APP, and the grants.
-- Replace the passwords; Flyway then creates all tables through AZS_APP (migrations use the
-- schema-qualified names AZS.<table>, so AZS_APP needs CREATE ANY TABLE-style grants,
-- or the DBA pre-creates the tables - see the comment at the end).

CREATE USER azs IDENTIFIED BY "CHANGE_ME" DEFAULT TABLESPACE users QUOTA UNLIMITED ON users;

-- The application connects as AZS_APP only (spring.datasource.username).
CREATE USER azs_app IDENTIFIED BY "CHANGE_ME";
GRANT CREATE SESSION TO azs_app;
ALTER USER azs_app DEFAULT TABLESPACE users QUOTA UNLIMITED ON users;

-- Flyway runs as AZS_APP and must be able to create objects in schema AZS.
GRANT CREATE ANY TABLE, ALTER ANY TABLE, DROP ANY TABLE, CREATE ANY INDEX, DROP ANY INDEX,
      CREATE ANY SEQUENCE, DROP ANY SEQUENCE, SELECT ANY TABLE, INSERT ANY TABLE, UPDATE ANY TABLE,
      DELETE ANY TABLE, LOCK ANY TABLE, COMMENT ANY TABLE, CREATE ANY TRIGGER TO azs_app;

-- 6-5: the audit log is append-only for the application. Revoke UPDATE/DELETE on it after V001:
--   REVOKE UPDATE ANY TABLE, DELETE ANY TABLE FROM azs_app;  -- then grant per table instead
-- A tighter alternative, preferred in production: have the DBA grant per-table privileges after
-- each release (SELECT/INSERT/UPDATE/DELETE on AZS.*, INSERT only on AUDIT_LOG).

-- 3-4-1: transparent data encryption on the tablespace is configured by the DBA (TDE), outside this script.
