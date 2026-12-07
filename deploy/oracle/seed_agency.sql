-- Run once, after the app has started and Flyway created the tables (connect as ASANZEMAN).
-- The agency the fake Yaghut logs in as (cif 9001).
INSERT INTO azs.agency (cif, code, name)
SELECT '9001', '0042', 'Sky Travel' FROM dual WHERE NOT EXISTS (SELECT 1 FROM azs.agency WHERE cif = '9001');
COMMIT;

-- Reasons a branch may reject an issuance request with (the admin maintains this list in the real system).
INSERT INTO azs.rejection_reason (kind, text, sort_order)
SELECT 'ISSUANCE', 'Documents are incomplete', 1 FROM dual
 WHERE NOT EXISTS (SELECT 1 FROM azs.rejection_reason WHERE kind = 'ISSUANCE' AND text = 'Documents are incomplete');
INSERT INTO azs.rejection_reason (kind, text, sort_order)
SELECT 'ISSUANCE', 'The customer does not meet the bank policy', 2 FROM dual
 WHERE NOT EXISTS (SELECT 1 FROM azs.rejection_reason WHERE kind = 'ISSUANCE' AND text = 'The customer does not meet the bank policy');
COMMIT;

-- Reasons a branch may reject a revocation request with.
INSERT INTO azs.rejection_reason (kind, text, sort_order)
SELECT 'REVOCATION', 'The guarantee is still in use', 1 FROM dual
 WHERE NOT EXISTS (SELECT 1 FROM azs.rejection_reason WHERE kind = 'REVOCATION' AND text = 'The guarantee is still in use');
COMMIT;

-- The agency as Yaghut knows it (D61, D63), the same as the fake Yaghut answers for national ID 10100000001:
-- its national ID, postal address and contact number (Yaghut's mobile; a 09 number gets the SMS about its
-- revocation requests). Fills only what is still empty, so an agency set up earlier is completed too.
UPDATE azs.agency
   SET national_id = NVL(national_id, '10100000001'),
       address     = NVL(address, 'تهران، خیابان آزادی، پلاک 001'),
       mobile      = NVL(mobile, '09120000001'),
       updated_at  = SYSTIMESTAMP
 WHERE cif = '9001';
COMMIT;
