-- V015: when a request reached each milestone the SRS reports (UC-AZS-13, UC-AZS-14): the customer completed it, the
-- branch rejected it, the revocation was confirmed; and how its latest inquiry run ended («آخرین وضعیت استعلام»). The
-- issue time is issued_at (V011). Set when the status changes, or when a run ends; rows that passed a milestone before
-- this migration keep NULL. Forward-fix only (D20).
ALTER TABLE azs.request ADD (
    submitted_at TIMESTAMP(6),
    rejected_at  TIMESTAMP(6),
    revoked_at   TIMESTAMP(6),
    last_inquiry VARCHAR2(10 CHAR),
    CONSTRAINT ck_request_last_inquiry CHECK (last_inquiry IN ('PASSED', 'BLOCKED', 'REJECTED'))
);
