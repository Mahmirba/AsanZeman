-- V001: the whole Asan Zeman schema in one migration (D62). Names are not schema-qualified: Flyway creates them in
-- spring.flyway.default-schema, which is azs.db.schema (D75): ASANZEMAN in the bank, AZS where db/dba/01 is used.
-- Until the first deployment that keeps data, every schema change is made here, in this file, and no V002 is added;
-- an environment built before a change is dropped and built again. After that deployment, D62 ends and changes are
-- new versioned migrations again (D20).
-- Conventions: RAW(16) ids with SYS_GUID() (5-1), audit columns on every table, VARCHAR2 in CHAR semantics so
-- Persian text fits. Nothing is partitioned (D43). Columns added after a table's first version sit at its end.

-------------------------------------------------------------------------------
-- Reference tables
-------------------------------------------------------------------------------

-- branch - synced nightly from Yaghut (D32); parent_branch set only by db/dba (4-3-5)
CREATE TABLE branch (
    branch_code     VARCHAR2(10 CHAR)  NOT NULL,
    name            VARCHAR2(200 CHAR) NOT NULL,
    city            VARCHAR2(100 CHAR),
    address         VARCHAR2(500 CHAR),
    tel             VARCHAR2(50 CHAR),
    fax             VARCHAR2(50 CHAR),
    zip_code        VARCHAR2(20 CHAR),
    parent_branch   VARCHAR2(10 CHAR)  NOT NULL,
    active          NUMBER(1)          DEFAULT 1 NOT NULL,
    last_synced_at  TIMESTAMP(6)       NOT NULL,
    created_at      TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at      TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    created_by      VARCHAR2(100 CHAR),
    updated_by      VARCHAR2(100 CHAR),
    CONSTRAINT pk_branch PRIMARY KEY (branch_code),
    CONSTRAINT fk_branch_parent FOREIGN KEY (parent_branch) REFERENCES branch (branch_code),
    CONSTRAINT ck_branch_active CHECK (active IN (0, 1))
);
CREATE INDEX ix_branch_parent ON branch (parent_branch);

-- agency - travel agencies allowed to register requests; cif = login identity (D35).
-- mobile: the contact number («شماره تماس»), Yaghut's customerDetailInfo mobile (D63); it may be a landline, and only
-- a 09xxxxxxxxx number is told about revocations by SMS.
-- national_id, address: the agency as Yaghut knows it (D61, SRS UC-AZS-7); NULL for an agency defined without the
-- lookup.
CREATE TABLE agency (
    id          RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    cif         VARCHAR2(20 CHAR)  NOT NULL,
    code        VARCHAR2(4 CHAR)   NOT NULL,
    name        VARCHAR2(200 CHAR) NOT NULL,
    active      NUMBER(1)          DEFAULT 1 NOT NULL,
    version     NUMBER(10)         DEFAULT 0 NOT NULL,
    created_at  TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at  TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    created_by  VARCHAR2(100 CHAR),
    updated_by  VARCHAR2(100 CHAR),
    mobile      VARCHAR2(30 CHAR),
    national_id VARCHAR2(11 CHAR),
    address     VARCHAR2(500 CHAR),
    CONSTRAINT pk_agency PRIMARY KEY (id),
    CONSTRAINT ux_agency_cif UNIQUE (cif),
    CONSTRAINT ux_agency_code UNIQUE (code),
    CONSTRAINT ck_agency_active CHECK (active IN (0, 1)),
    CONSTRAINT ck_agency_code_digits CHECK (REGEXP_LIKE(code, '^[0-9]{4}$'))
);
-- one agency per national ID (NULLs may repeat)
CREATE UNIQUE INDEX ux_agency_national_id ON agency (national_id);

-- rejection_reason - admin-managed; kind separates issuance from revocation reasons
CREATE TABLE rejection_reason (
    id          RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    kind        VARCHAR2(16 CHAR)  NOT NULL,
    text        VARCHAR2(500 CHAR) NOT NULL,
    active      NUMBER(1)          DEFAULT 1 NOT NULL,
    sort_order  NUMBER(5)          DEFAULT 0 NOT NULL,
    created_at  TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at  TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    created_by  VARCHAR2(100 CHAR),
    updated_by  VARCHAR2(100 CHAR),
    CONSTRAINT pk_rejection_reason PRIMARY KEY (id),
    CONSTRAINT ck_rejection_reason_kind CHECK (kind IN ('ISSUANCE', 'REVOCATION')),
    CONSTRAINT ck_rejection_reason_active CHECK (active IN (0, 1))
);

-- scheduler_lock - ShedLock table for leader election (3-3-7)
CREATE TABLE scheduler_lock (
    name        VARCHAR2(64 CHAR)  NOT NULL,
    lock_until  TIMESTAMP(3)       NOT NULL,
    locked_at   TIMESTAMP(3)       NOT NULL,
    locked_by   VARCHAR2(255 CHAR) NOT NULL,
    CONSTRAINT pk_scheduler_lock PRIMARY KEY (name)
);

-- tracking_counter - per branch + agency + Jalali day (D12)
CREATE TABLE tracking_counter (
    branch_code  VARCHAR2(10 CHAR) NOT NULL,
    agency_code  VARCHAR2(4 CHAR)  NOT NULL,
    day          VARCHAR2(6 CHAR)  NOT NULL,
    last_value   NUMBER(4)         DEFAULT 0 NOT NULL,
    CONSTRAINT pk_tracking_counter PRIMARY KEY (branch_code, agency_code, day),
    CONSTRAINT ck_tracking_counter_range CHECK (last_value BETWEEN 0 AND 9999)
);

-- audit_log - append only (6-5): the trigger below refuses every UPDATE and DELETE, also for the schema owner (D75);
-- where the app has its own account, db/dba/03 also gives it INSERT only
CREATE TABLE audit_log (
    id           RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    user_id      RAW(16),
    user_name    VARCHAR2(100 CHAR),
    user_role    VARCHAR2(16 CHAR),
    entity_type  VARCHAR2(64 CHAR)  NOT NULL,
    entity_id    RAW(16),
    action       VARCHAR2(32 CHAR)  NOT NULL,
    old_value    CLOB,
    new_value    CLOB,
    reason       VARCHAR2(500 CHAR),
    ip_address   VARCHAR2(45 CHAR),
    user_agent   VARCHAR2(500 CHAR),
    correlation_id VARCHAR2(64 CHAR),
    created_at   TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT pk_audit_log PRIMARY KEY (id)
);
CREATE INDEX ix_audit_entity ON audit_log (entity_type, entity_id, created_at);
CREATE INDEX ix_audit_user ON audit_log (user_id, created_at);

CREATE OR REPLACE TRIGGER trg_audit_log_append_only
    BEFORE UPDATE OR DELETE ON audit_log
BEGIN
    RAISE_APPLICATION_ERROR(-20601, 'audit_log is append-only');
END;
/

-------------------------------------------------------------------------------
-- Authentication (6.2, D5, D7, D33)
-------------------------------------------------------------------------------

-- app_user - bank users, filled from personnelInfo at every login (D33)
CREATE TABLE app_user (
    id                 RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    account_name       VARCHAR2(100 CHAR) NOT NULL,
    prsn_code          VARCHAR2(50 CHAR),
    personel_user_name VARCHAR2(100 CHAR),
    branch_code        VARCHAR2(10 CHAR)  NOT NULL,
    branch_name        VARCHAR2(200 CHAR),
    job_position       VARCHAR2(200 CHAR),
    job                VARCHAR2(200 CHAR),
    role               VARCHAR2(16 CHAR)  NOT NULL,
    last_login_at      TIMESTAMP(6)       NOT NULL,
    created_at         TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at         TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    created_by         VARCHAR2(100 CHAR),
    updated_by         VARCHAR2(100 CHAR),
    CONSTRAINT pk_app_user PRIMARY KEY (id),
    CONSTRAINT ux_app_user_account_name UNIQUE (account_name),
    CONSTRAINT ck_app_user_role CHECK (role IN ('BRANCH', 'ADMIN'))
);

-- refresh_tokens - only a SHA-256 hash of each token is stored; one family per login (6, D7)
-- subject_id is the bank user's or the agency's id; role and branch_code are the session's snapshot, so the
-- branch stays fixed for the whole session (D33). expires_at is the end of the session and does not move on rotation.
-- actor_name: the Yaghut user who logged in for an agency, so a refresh keeps naming the person (ASVS 7.1).
CREATE TABLE refresh_tokens (
    id           RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    family_id    RAW(16)            NOT NULL,
    subject_id   RAW(16)            NOT NULL,
    subject_name VARCHAR2(100 CHAR) NOT NULL,
    role         VARCHAR2(16 CHAR)  NOT NULL,
    branch_code  VARCHAR2(10 CHAR),
    token_hash   VARCHAR2(64 CHAR)  NOT NULL,
    expires_at   TIMESTAMP(6)       NOT NULL,
    used_at      TIMESTAMP(6),
    revoked_at   TIMESTAMP(6),
    created_at   TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    actor_name   VARCHAR2(100 CHAR),
    CONSTRAINT pk_refresh_tokens PRIMARY KEY (id),
    CONSTRAINT ux_refresh_tokens_hash UNIQUE (token_hash)
);
CREATE INDEX ix_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX ix_refresh_tokens_expires ON refresh_tokens (expires_at);

-- jwt_blacklist - access tokens revoked before they expire (logout); rows are only needed until expires_at
CREATE TABLE jwt_blacklist (
    jti        VARCHAR2(64 CHAR) NOT NULL,
    expires_at TIMESTAMP(6)      NOT NULL,
    revoked_at TIMESTAMP(6)      DEFAULT SYSTIMESTAMP NOT NULL,
    reason     VARCHAR2(50 CHAR),
    CONSTRAINT pk_jwt_blacklist PRIMARY KEY (jti)
);
CREATE INDEX ix_jwt_blacklist_expires ON jwt_blacklist (expires_at);

-- yaghut_session - the agency's and customer's own Yaghut session, kept server-side next to their Asan Zeman
-- session (5.4, D7, D35). One row per login, keyed by the refresh-token family. The cookie never reaches a panel.
-- Rows are only needed until expires_at; the scheduler purges them.
CREATE TABLE yaghut_session (
    family_id   RAW(16)            NOT NULL,
    jsession_id VARCHAR2(200 CHAR) NOT NULL,
    expires_at  TIMESTAMP(6),
    created_at  TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT pk_yaghut_session PRIMARY KEY (family_id)
);
CREATE INDEX ix_yaghut_session_expires ON yaghut_session (expires_at);

-------------------------------------------------------------------------------
-- Requests (D12, D21, D52)
-------------------------------------------------------------------------------

-- request - the customer's details are a plain-text snapshot taken at registration (D2, D21, D22).
-- locked_by .. issued_at: the branch's work (4.1): the ownership lock that outlives one HTTP call (D1), the rejection
-- the branch chose, and the guarantee number it recorded.
-- submitted_at .. last_inquiry: when the request reached each milestone the SRS reports (UC-AZS-13, UC-AZS-14) and how
-- its latest inquiry run ended («آخرین وضعیت استعلام»); the issue time is issued_at. Set when the status changes, or
-- when a run ends.
-- A revocation is a stage of the request, not a request of its own (D73): revocation_requested_by/at say who asked for
-- it; a rejected revocation's reason and comment go into rejection_reason_id/rejection_comment (an issuance rejection
-- ends the request, so the two never meet).
CREATE TABLE request (
    id                        RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    tracking_code             VARCHAR2(20 CHAR)  NOT NULL,
    status                    VARCHAR2(32 CHAR)  NOT NULL,
    agency_id                RAW(16)            NOT NULL,
    branch_code               VARCHAR2(10 CHAR)  NOT NULL,
    amount                    NUMBER(16)         NOT NULL,
    due_date                  DATE               NOT NULL,
    customer_cif              VARCHAR2(20 CHAR),
    customer_code             VARCHAR2(10 CHAR)  NOT NULL,
    customer_first_name       VARCHAR2(100 CHAR),
    customer_last_name        VARCHAR2(100 CHAR),
    customer_full_name        VARCHAR2(200 CHAR),
    customer_father_name      VARCHAR2(100 CHAR),
    customer_birth_date       DATE,
    customer_mobile           VARCHAR2(20 CHAR),
    customer_ssn              VARCHAR2(30 CHAR),
    customer_cert_serial      VARCHAR2(50 CHAR),
    customer_cert_series      VARCHAR2(50 CHAR),
    customer_personality      VARCHAR2(20 CHAR),
    customer_gender           VARCHAR2(20 CHAR),
    registered_by             VARCHAR2(100 CHAR) NOT NULL,
    registered_at             TIMESTAMP(6)       NOT NULL,
    version                   NUMBER(10)         DEFAULT 0 NOT NULL,
    created_at                TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at                TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    created_by                VARCHAR2(100 CHAR),
    updated_by                VARCHAR2(100 CHAR),
    locked_by                 RAW(16),
    locked_by_name            VARCHAR2(100 CHAR),
    locked_at                 TIMESTAMP(6),
    last_activity_at          TIMESTAMP(6),
    rejection_reason_id       RAW(16),
    rejection_comment         VARCHAR2(200 CHAR),
    guarantee_number          VARCHAR2(30 CHAR),
    issued_at                 TIMESTAMP(6),
    submitted_at              TIMESTAMP(6),
    rejected_at               TIMESTAMP(6),
    revoked_at                TIMESTAMP(6),
    revocation_requested_by   VARCHAR2(100 CHAR),
    revocation_requested_at   TIMESTAMP(6),
    last_inquiry              VARCHAR2(10 CHAR),
    CONSTRAINT pk_request PRIMARY KEY (id),
    CONSTRAINT ux_request_tracking_code UNIQUE (tracking_code),
    CONSTRAINT fk_request_agency FOREIGN KEY (agency_id) REFERENCES agency (id),
    CONSTRAINT fk_request_branch FOREIGN KEY (branch_code) REFERENCES branch (branch_code),
    CONSTRAINT ck_request_status CHECK (status IN ('REGISTERED_AT_AGENCY', 'PENDING_BRANCH_REVIEW',
        'UNDER_ACTION', 'ISSUED', 'REVOCATION_PENDING', 'REVOCATION_UNDER_ACTION', 'REJECTED', 'CANCELLED',
        'REVOKED')),
    CONSTRAINT ck_request_amount CHECK (amount > 0),
    CONSTRAINT ck_request_customer_code CHECK (REGEXP_LIKE(customer_code, '^[0-9]{10}$')),
    -- a request is locked when its holder is set, and then it also says since when
    CONSTRAINT ck_request_lock
        CHECK ((locked_by IS NULL AND locked_at IS NULL) OR (locked_by IS NOT NULL AND locked_at IS NOT NULL)),
    CONSTRAINT fk_request_rejection_reason FOREIGN KEY (rejection_reason_id) REFERENCES rejection_reason (id),
    CONSTRAINT ck_request_last_inquiry CHECK (last_inquiry IN ('PASSED', 'BLOCKED', 'REJECTED'))
);
-- the agency's list and the duplicate-registration guard (D47)
CREATE INDEX ix_request_agency ON request (agency_id, customer_code, registered_at);
-- the branch inbox (4.4) and its status filter
CREATE INDEX ix_request_branch_status ON request (branch_code, status);
-- the customer finds the requests waiting for them by national code
CREATE INDEX ix_request_customer ON request (customer_code, status);
-- one guarantee, one request (NULLs may repeat)
CREATE UNIQUE INDEX ux_request_guarantee_number ON request (guarantee_number);
-- the idle-lock job looks for reviews nobody touched
CREATE INDEX ix_request_review_idle ON request (status, last_activity_at);
-- the hourly 7-day rule looks for requests by status and registration time
CREATE INDEX ix_request_status_registered ON request (status, registered_at);

CREATE TABLE request_companion (
    id               RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    request_id       RAW(16)            NOT NULL,
    sort_order       NUMBER(2)          NOT NULL,
    full_name        VARCHAR2(100 CHAR) NOT NULL,
    national_code    VARCHAR2(10 CHAR)  NOT NULL,
    birth_date       DATE               NOT NULL,
    passport_number  VARCHAR2(30 CHAR)  NOT NULL,
    created_at       TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT pk_request_companion PRIMARY KEY (id),
    CONSTRAINT fk_companion_request FOREIGN KEY (request_id) REFERENCES request (id),
    CONSTRAINT ux_companion_order UNIQUE (request_id, sort_order),
    CONSTRAINT ck_companion_order CHECK (sort_order BETWEEN 1 AND 5),
    CONSTRAINT ck_companion_code CHECK (REGEXP_LIKE(national_code, '^[0-9]{10}$'))
);

-------------------------------------------------------------------------------
-- SMS outbox (6.4, D40)
-------------------------------------------------------------------------------

-- One recipient per row, written in the same transaction as the status change that causes it. PENDING rows are tried
-- when next_attempt_at is due; SENT rows keep the SMS centre smsId for tracing; DEAD rows (the SMS centre answered 400)
-- are never retried and are kept for ops.
CREATE TABLE outbox_message (
    id               RAW(16)             DEFAULT SYS_GUID() NOT NULL,
    mobile           VARCHAR2(11 CHAR)   NOT NULL,
    template_code    VARCHAR2(40 CHAR)   NOT NULL,
    message_text     VARCHAR2(2000 CHAR) NOT NULL,
    request_id       RAW(16),
    status           VARCHAR2(10 CHAR)   DEFAULT 'PENDING' NOT NULL,
    attempts         NUMBER(5)           DEFAULT 0 NOT NULL,
    next_attempt_at  TIMESTAMP(6)        NOT NULL,
    sms_id           VARCHAR2(100 CHAR),
    last_error       VARCHAR2(500 CHAR),
    sent_at          TIMESTAMP(6),
    created_at       TIMESTAMP(6)        DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at       TIMESTAMP(6)        DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT pk_outbox_message PRIMARY KEY (id),
    CONSTRAINT ck_outbox_status CHECK (status IN ('PENDING', 'SENT', 'DEAD')),
    CONSTRAINT ck_outbox_mobile CHECK (REGEXP_LIKE(mobile, '^09[0-9]{9}$'))
);
CREATE INDEX ix_outbox_due ON outbox_message (status, next_attempt_at);
CREATE INDEX ix_outbox_request ON outbox_message (request_id);

-------------------------------------------------------------------------------
-- Customer login by SMS code (6.3, D34)
-------------------------------------------------------------------------------

-- The Notifier makes and checks the 4-digit code, so none is stored here: only the id it gave us (otp_id), when it was
-- sent, and whether it was used. mobile: OtpValidate wants the number the code was sent to.
CREATE TABLE otp_challenge (
    id            RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    national_code VARCHAR2(10 CHAR)  NOT NULL,
    otp_id        VARCHAR2(100 CHAR) NOT NULL,
    family_id     RAW(16)            NOT NULL,
    sent_at       TIMESTAMP(6)       NOT NULL,
    status        VARCHAR2(10 CHAR)  DEFAULT 'SENT' NOT NULL,
    mobile        VARCHAR2(20 CHAR),
    CONSTRAINT pk_otp_challenge PRIMARY KEY (id),
    CONSTRAINT ck_otp_challenge_status CHECK (status IN ('SENT', 'VERIFIED'))
);

-- Wrong codes are counted per customer, not per code, so asking for a new code does not reset the count (D34).
CREATE TABLE otp_lockout (
    national_code  VARCHAR2(10 CHAR) NOT NULL,
    wrong_attempts NUMBER(3)         DEFAULT 0 NOT NULL,
    locked_until   TIMESTAMP(6),
    CONSTRAINT pk_otp_lockout PRIMARY KEY (national_code)
);

-------------------------------------------------------------------------------
-- Inquiries (5.1)
-------------------------------------------------------------------------------

-- active_request_id equals request_id while a run is RUNNING and is NULL otherwise, so the unique key allows only
-- one running run per request: a double click can never start two (Oracle lets a unique key repeat NULLs).
CREATE TABLE inquiry_run (
    id                RAW(16)           NOT NULL,
    request_id        RAW(16)           NOT NULL,
    status            VARCHAR2(10 CHAR) NOT NULL,
    decision          VARCHAR2(10 CHAR),
    active_request_id RAW(16),
    started_at        TIMESTAMP(6)      NOT NULL,
    finished_at       TIMESTAMP(6),
    CONSTRAINT pk_inquiry_run PRIMARY KEY (id),
    CONSTRAINT ux_inquiry_run_active UNIQUE (active_request_id),
    CONSTRAINT ck_inquiry_run_status CHECK (status IN ('RUNNING', 'FINISHED', 'STALE')),
    CONSTRAINT ck_inquiry_run_decision CHECK (decision IN ('REJECT', 'BLOCKED', 'PROCEED'))
);
CREATE INDEX ix_inquiry_run_request ON inquiry_run (request_id, started_at);

-- One row per inquiry per run. gender and birth_date are only set for Sabte Ahval, the source of both (D26).
CREATE TABLE inquiry_result (
    run_id       RAW(16)            NOT NULL,
    inquiry_type VARCHAR2(20 CHAR)  NOT NULL,
    result       VARCHAR2(10 CHAR)  NOT NULL,
    failure_kind VARCHAR2(15 CHAR),
    message_key  VARCHAR2(100 CHAR),
    gender       VARCHAR2(10 CHAR),
    birth_date   DATE,
    finished_at  TIMESTAMP(6)       NOT NULL,
    CONSTRAINT pk_inquiry_result PRIMARY KEY (run_id, inquiry_type),
    CONSTRAINT fk_inquiry_result_run FOREIGN KEY (run_id) REFERENCES inquiry_run (id),
    CONSTRAINT ck_inquiry_result_result CHECK (result IN ('PASSED', 'NEGATIVE', 'FAILED', 'SKIPPED'))
);

-------------------------------------------------------------------------------
-- Collateral (4.3)
-------------------------------------------------------------------------------

-- One row per deposit allocation. Balances are never stored (D16): only what was taken from or blocked in each
-- deposit, and what that is worth to the bank.
CREATE TABLE collateral (
    id             RAW(16)            DEFAULT SYS_GUID() NOT NULL,
    request_id     RAW(16)            NOT NULL,
    deposit_number VARCHAR2(30 CHAR)  NOT NULL,
    kind           VARCHAR2(10 CHAR)  NOT NULL,
    price_class    VARCHAR2(10 CHAR)  NOT NULL,
    share_percent  NUMBER(3)          NOT NULL,
    factor         NUMBER(5, 2)       NOT NULL,
    allocated      NUMBER(19)         NOT NULL,
    collateral     NUMBER(19)         NOT NULL,
    created_at     TIMESTAMP(6)       DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT pk_collateral PRIMARY KEY (id),
    CONSTRAINT fk_collateral_request FOREIGN KEY (request_id) REFERENCES request (id),
    CONSTRAINT ck_collateral_kind CHECK (kind IN ('CASH', 'PLEDGE')),
    CONSTRAINT ck_collateral_price_class CHECK (price_class IN ('CHEAP', 'EXPENSIVE')),
    CONSTRAINT ck_collateral_amounts CHECK (allocated > 0 AND collateral >= allocated)
);
CREATE INDEX ix_collateral_request ON collateral (request_id);
