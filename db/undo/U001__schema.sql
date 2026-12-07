-- Reverses V001: drops every table of schema AZS and Flyway's history, so the next start (or `flyway migrate`) builds
-- the schema again from V001__schema.sql (D62). Run as the migration account or the schema owner.
-- ONLY for an environment whose data may be lost (development, CI, test). Never on UAT or production.
DROP TABLE azs.collateral CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.inquiry_result CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.inquiry_run CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.otp_lockout CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.otp_challenge CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.outbox_message CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.request_companion CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.request CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.yaghut_session CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.jwt_blacklist CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.refresh_tokens CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.app_user CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.audit_log CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.tracking_counter CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.scheduler_lock CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.rejection_reason CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.agency CASCADE CONSTRAINTS PURGE;
DROP TABLE azs.branch CASCADE CONSTRAINTS PURGE;
DROP TABLE azs."flyway_schema_history" PURGE;
