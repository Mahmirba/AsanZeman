-- Runs as SYSDBA inside the gvenzl/oracle-free container (container-entrypoint-initdb.d).
-- The bank setup (D75): one account, ASANZEMAN, that owns the schema, with only the rights the bank gives it.
ALTER SESSION SET CONTAINER = FREEPDB1;
CREATE USER asanzeman IDENTIFIED BY test DEFAULT TABLESPACE users QUOTA UNLIMITED ON users;
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE TRIGGER TO asanzeman;
