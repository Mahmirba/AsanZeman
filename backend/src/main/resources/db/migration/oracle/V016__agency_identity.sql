-- V016: the agency as Yaghut knows it (D61, SRS UC-AZS-7). The admin looks an agency up by its national ID, and its
-- address and phone come with it. Agencies defined before this migration keep NULL until they are looked up again.
-- Forward-fix only (D20).
ALTER TABLE azs.agency ADD (
    national_id VARCHAR2(11 CHAR),
    address     VARCHAR2(500 CHAR),
    phone       VARCHAR2(30 CHAR)
);
-- one agency per national ID (NULLs may repeat)
CREATE UNIQUE INDEX azs.ux_agency_national_id ON azs.agency (national_id);
