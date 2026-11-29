-- Reverses V002. Only for an environment that never held business data.
DROP INDEX azs.ix_audit_user;
DROP INDEX azs.ix_audit_entity;
DROP TABLE azs.audit_log;
DROP TABLE azs.tracking_counter;
DROP TABLE azs.scheduler_lock;
DROP TABLE azs.rejection_reason;
DROP TABLE azs.agency;
DROP INDEX azs.ix_branch_parent;
DROP TABLE azs.branch;
DELETE FROM azs."flyway_schema_history" WHERE version = '002';
