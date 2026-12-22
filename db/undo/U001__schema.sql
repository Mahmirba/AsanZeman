-- Reverses V001: drops every table of the application schema (azs.db.schema, D75; dropping audit_log also drops its
-- trigger) and Flyway's history, so the next start (or `flyway migrate`) builds
-- the schema again from V001__schema.sql (D62). Run as the schema owner (ASANZEMAN in the bank), or
-- after ALTER SESSION SET CURRENT_SCHEMA = <schema> as the migration account.
-- ONLY for an environment whose data may be lost (development, CI, test). Never on UAT or production.
DROP TABLE collateral CASCADE CONSTRAINTS PURGE;
DROP TABLE inquiry_result CASCADE CONSTRAINTS PURGE;
DROP TABLE inquiry_run CASCADE CONSTRAINTS PURGE;
DROP TABLE otp_lockout CASCADE CONSTRAINTS PURGE;
DROP TABLE otp_challenge CASCADE CONSTRAINTS PURGE;
DROP TABLE outbox_message CASCADE CONSTRAINTS PURGE;
DROP TABLE request_companion CASCADE CONSTRAINTS PURGE;
DROP TABLE request CASCADE CONSTRAINTS PURGE;
DROP TABLE yaghut_session CASCADE CONSTRAINTS PURGE;
DROP TABLE jwt_blacklist CASCADE CONSTRAINTS PURGE;
DROP TABLE refresh_tokens CASCADE CONSTRAINTS PURGE;
DROP TABLE app_user CASCADE CONSTRAINTS PURGE;
DROP TABLE audit_log CASCADE CONSTRAINTS PURGE;
DROP TABLE tracking_counter CASCADE CONSTRAINTS PURGE;
DROP TABLE scheduler_lock CASCADE CONSTRAINTS PURGE;
DROP TABLE rejection_reason CASCADE CONSTRAINTS PURGE;
DROP TABLE agency CASCADE CONSTRAINTS PURGE;
DROP TABLE branch CASCADE CONSTRAINTS PURGE;
DROP TABLE "flyway_schema_history" PURGE;
