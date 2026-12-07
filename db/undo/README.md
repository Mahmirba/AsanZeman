# Manual undo scripts

Until the first deployment that keeps data, the whole schema is one migration, `V001__schema.sql`, and every schema
change edits it (D62). A database built before such a change no longer matches V001 (Flyway's checksum check fails at
startup), so it is rebuilt: run `U001__schema.sql` to drop every table and Flyway's history, then start the
application (or run `flyway migrate`) to build the schema again. Its data is lost, so this is for development, CI and
test environments only.

After that first deployment, D62 ends and migrations are forward-fix only again (D20): Flyway undo is a paid feature,
so a risky migration gets a hand-written rollback here, named after the migration it reverses (`U002__…sql` for
`V002__…sql`), for the DBA to run by hand. Keep it in step with the migration it undoes.
