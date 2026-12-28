# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

AsanZeman (آسان ضمان) is a bank system for issuing *travel-return guarantees* (ضمانتنامه بازگشت از سفر). A travel agency registers a request, the customer completes it (9 inquiries, then collateral from their own deposits), and a branch user reviews, approves, and issues the guarantee manually in Farangin. Three panels: bank (branch + admin, intranet), agency (DMZ), customer (DMZ).

**Scope right now: backend plus the UI in `ui/` (D57, D58, D59; D57 supersedes D31).** Two parts, deployed apart (D59): the **public** part (agency + customer, DMZ) and the **bank** part (branch + admin, intranet). One jar, deployed twice with `azs.api.part=PUBLIC|BANK` (default `ALL`); two Angular apps (`ui/projects/public`, `ui/projects/bank`) sharing `ui/projects/shared`.

## Sources of truth, in order

1. `plan.md` — the implementation plan and the **decision log D1–D78**. When anything below, a skill, or a sample project disagrees with it, `plan.md` wins.
2. `docs/architecture/AsanZeman_Architecture_Document_v1.1.docx` — the architecture document (Persian). Section references like §4-3-4 point here. Diagram sources are in `docs/architecture/diagrams/` and `docs/architecture/sequence/`.
3. SRS-AZS v1.0 — business rules the architecture doesn't spell out (collateral formulas, rejection messages).

Never change a decision silently. If a task needs a different answer than a Dx decision, stop and ask; if the product owner agrees, record a new Dxx row in `plan.md` first.

## Stack (D9, D24, D25)

- Java **26** with `--enable-preview` (compile, Surefire/Failsafe `argLine`, and the `java` command). Java 26 is not LTS; Boot 4.1 supports Java 17–27.
- Spring Boot **4.1.1**, Spring Modulith **2.1.x**, Spring Data JPA / Hibernate 7, Spring Security (first-party RS256 JWT), Spring Web Services + WSS4J (AAA SOAP), Resilience4j, Flyway (`flyway-database-oracle`), ShedLock (JDBC provider on `scheduler_lock`), Lombok, springdoc-openapi, Micrometer + OpenTelemetry, log4j2 with JSON/ECS layout.
- Oracle 19c+ is the **only** store. No Redis, Kafka, object storage, or second datasource (D41).
- `spring.threads.virtual.enabled=true`. `StructuredTaskScope` is used **only in `StageRunner`** (inquiry module). No bulkhead, semaphore, or rate limiter (D23).
- Build: Maven. Do not add a `settings.xml` mirror; the SettleIt mirror (`nexus.rahkar.team`) does not apply to this project. Dependencies come from Maven Central or whatever mirror the bank provides later. Maven Central is not reachable from the Claude cloud workspace, so code written there is compiled on the developer machine or CI.

## Layout

Single Maven module. Package root `com.sb24.asanzeman`. Spring Modulith modules, one package each:

```
auth/ request/ inquiry/ notification/ report/ scheduler/ integration/ shared/
```

Inside a module, use **hexagonal architecture** (D49, ADR-017):

```
<module>/
├── domain/            pure Java — no Spring, JPA or Jackson
│   ├── model/         aggregates, entities, value objects, domain exceptions; behaviour lives here
│   ├── port/in/       use-case interfaces + command/result records (the module's @NamedInterface)
│   ├── port/out/      interfaces the module needs: repositories, external services, outbox, clock
│   └── service/       domain services (CollateralCalculator, BranchAccessPolicy, ...)
├── application/       use-case implementations: @Service, @Transactional, depend only on ports
└── infrastructure/
    ├── web/           @RestController + DTOs; inject port/in, never a service class
    ├── persistence/   *JpaEntity, SpringData*Repository, mapper, adapter implementing port/out
    └── external/      adapters over integration/ clients implementing port/out
```

Rules enforced by ArchUnit and the Modulith verification test (build fails otherwise): `domain` imports only `domain` and the JDK; `application` never imports `infrastructure`; another module is reached only through its `port/in`; `JpaRepository` is injected only inside `persistence`. JPA entities and domain models are separate classes with a mapper.

Configuration: one `config/application.properties` at the repository root, beside `backend/` (D36, D77, D78) — **not** in `src/main/resources`, so not inside the jar; it is found from the root or from `backend/` (`ConfigFileLocation`). No profile files; secrets are `CHANGE_ME` in git. The schema is one Flyway migration, `src/main/resources/db/migration/oracle/V001__schema.sql` (D62); DBA-only scripts (schema users, grants, branch replacement) in `db/dba/`; manual undo scripts in `db/undo/`.

## Conventions that are easy to get wrong

- **No `Idempotency-Key`** header, filter, or table (D46). Repeated commands are rejected by the state machine (409) and the `NOWAIT` row lock. A second *registration* for the same agency + national code within `azs.request.duplicate-window` (10 s) is rejected with 409 under a `FOR UPDATE` lock on the `agency` row (D47).
- **Ownership lock** (D1, D66): `locked_by`, `locked_at`, `last_activity_at` on `request`; every change goes through `SELECT … FOR UPDATE NOWAIT` (`@Lock(PESSIMISTIC_WRITE)` + `jakarta.persistence.lock.timeout=0`). ORA-00054 → 409. There is **no `UNDER_REVIEW`**: «اقدام» gives `UNDER_ACTION`, where the holder issues (or completes a revocation), rejects, or «لغو اقدام» (D44) = `abandon`; `UNDER_ACTION` auto-releases to `PENDING_BRANCH_REVIEW` after 60 min idle.
- **Withdraw vs revoke** (D11, D66, D73): «انصراف» from `REGISTERED_AT_AGENCY` or `PENDING_BRANCH_REVIEW` → `CANCELLED`. A revocation is a **stage of the same request** — no request type, no second row, no new tracking code: only `ISSUED` → `REVOCATION_PENDING`; «اقدام» → `REVOCATION_UNDER_ACTION` (held, auto-released after 60 min idle back to `REVOCATION_PENDING`); completing it → `REVOKED`, rejecting it → `ISSUED`. In `UNDER_ACTION` the agency can do nothing (409 `request.revocation-not-available`). There is **no `EXPIRED`** status and no expiry job (D19).
- **Inquiries** (D3, D26, D27): stage 1 = Sabte Ahval; stage 2 = the other 8 in parallel; results `PASSED | NEGATIVE | FAILED | SKIPPED`. Only `NEGATIVE` rejects; `FAILED` blocks and allows «تلاش مجدد». Stage deadlines 10 s / 15 s; a retry starts only if the remaining stage time ≥ the service timeout. Gender and birth date come from Sabte Ahval, never from Yaghut.
- **Customer data** (D2, D21, D22): snapshot from Yaghut `customerDetailInfo` at registration, stored **plain text**, used for the request's whole life. **Nothing is masked anywhere** (there is no masking switch).
- **Balances** are never stored and are read once, when the customer chooses collateral. No re-check at approval (D16 withdrawn).
- **Collateral** (D14, D15, D18): cash ≥ 20 %; pledge = `(amount − cash) × factor`, cheap deposits first (×1.00) then expensive (×1.05, ≤ 95 % of balance); `BigDecimal`, round **up** to whole rials.
- **Tokens** (D5, D7, D78): RS256 JWT, `Authorization: Bearer` only, **no cookies, no CSRF**. Access 15 min; refresh 8 h with rotation + reuse detection (bank/agency); customer gets one 30-min session, no refresh. The key pair is `backend/src/main/resources/jwt/private-key.pem` and `public-key.pem`, committed and read from the jar; there is no key setting. The bank keeps its own pair in its own repository.
- **OTP** (D34): Notifier generates and checks the 4-digit code (`SendOtp` / `OtpValidate`, synchronous, not through the outbox). We store only `sId`, attempts and lockout: 3 wrong attempts **per customer** → 15 min lock; 120 s validity.
- **SMS** (D40): notification SMS only via the outbox and `SendSimpleSms`; numbers as `0989xxxxxxxxx` (stored as `09…`). 400 → dead-letter + alert; 403 → alert + long backoff; 5xx/timeout → retry with backoff.
- **Yaghut** (D35): session-based; send **only** the `JSESSIONID` cookie. Technical account for `BranchSyncJob`, the admin's agency lookup (D61) and the customer's deposits (D72); the agency's own session for everything in the agency panel. Customers do not log in to Yaghut (D72). Never retry `InvalidCredentialsWSException` on the technical account. Errors are recognised by the `exception` field, never by HTTP status alone.
- **Gateway token** (D28): OAuth2 client credentials, in-memory, refreshed 5 min before expiry, single-flight; used only by the 9 inquiry clients and personnelInfo. Notifier and ARcaptcha do **not** use it.
- **Bank login** (D33, D37, D39): ARcaptcha first (fail closed) → AAA `GetRoleWindows` (Spring WS, UsernameToken PasswordText, `mustUnderstand="0"`, no Timestamp) → personnelInfo for `abrnchcod` (string). Roles `Branch`→BRANCH, `Admin`→ADMIN.
- **Branches** (D32, D45): synced nightly from Yaghut; `parent_branch` set only by DBA script; `can_act = user.branch == request.branch_code || user.branch == parent_branch(request.branch_code)`. **Not cached** — read the table.
- **National code** (D30): `@IranianNationalCode` — normalise Persian/Arabic digits, exactly 10 digits, reject repeated digits, checksum. Always on.
- **Reports** (D42): CSV only (UTF-8 with BOM), streamed row by row from paged queries. No Excel, no POI.
- **One migration** (D62): until the first deployment that keeps data, every schema change edits `V001__schema.sql` (the column goes into its `CREATE TABLE`); never add a `V002`. A database built before the change is dropped with `db/undo/U001__schema.sql` and rebuilt. After that deployment D62 ends: changes are new versioned migrations, forward-fix only (D20).
- **Tables are not partitioned** (D43). `audit_log` is append-only: the trigger `trg_audit_log_append_only` refuses UPDATE and DELETE (D75); with a separate app account it also gets INSERT-only grants.
- **Schema** (D75): never schema-qualify a table in SQL. The schema is `azs.db.schema` (`ASANZEMAN` in the bank and locally, where the app connects as the schema owner; default `AZS`); every connection starts in it.
- **TLS** (D38): verify by default; `azs.integration.<service>.tls.skip-verify` per client only; never touch JVM-wide trust.
- **Errors** (decided 1405/08/25): RFC 7807 Problem Details via `ProblemDetail` / `@RestControllerAdvice`; Persian messages from `messages_fa.properties` (SRS texts, «شماه» corrected to «شماره»). Technical failures are 503 "بعداً تلاش کنید", never 400.
- **Coverage gate** (D50): every class gets a test in the same commit. JaCoCo `check` in `verify`: 100 % line + branch for `domain` and `application`, >= 90 % line for `infrastructure`; only `*Application`, `config/`, the AAA JAXB classes (generated once, kept in source, D74) and Lombok-generated code are excluded. By layer: domain -> plain JUnit; use cases -> Mockito on out-ports; web -> `@WebMvcTest` + `@MockitoBean` use cases; persistence -> `@DataJpaTest` on Testcontainers Oracle; external -> WireMock / `MockWebServiceServer`.
- **Tests**: `@MockitoBean` only at our own boundaries, **never for external services**; external services are WireMock stubs + in-app fakes, with synthetic personas (`1000000011` all pass, `1000000028` deceased, `1000000036` Sabte Ahval mismatch, `1000000044` Shahkar mismatch, `1000000125` Sepad timeout then pass). Integration tests use Testcontainers Oracle and are gated by `-Dintegration=true`. No real bank data in the repo.

## Skills

The `spring-boot-4-skills` plugin is installed. Use these: `spring-modulith`, `hexagonal-architecture`, `layered-architecture` (only for what hexagonal leaves open), `domain-driven-design`, `flyway-migrations`, `spring-data-jpa`, `transactional-patterns`, `spring-security-jwt`, `security-audit-logging`, `http-interface-clients`, `resilience-retry`, `async-execution`, `scheduled-tasks`, `configuration-properties`, `problem-details-rfc9457`, `rest-api-conventions`, `openapi-first`, `testing-pyramid`, `production-observability`, `container-native-deployment`, and the `spring-reviewer` / `spring-security-reviewer` agents after each phase.

Do **not** apply: `idempotency-patterns`, `spring-data-redis`, `spring-cloud-gateway`, `webflux-reactive-patterns`, `multi-tenancy`, `event-driven-messaging`, `spring-batch`, `hateoas`, `api-versioning`, Spring AI / MCP skills. They contradict decisions above.

## Reference project

`settleit` (same team, Spring Boot 4 + Java 25 + PostgreSQL + Redis) is the style reference for Lombok usage, entity state methods, `UrlMappings`/`Pagination`/`ValidationPatterns`, `JalaliDateConverter`, logging filters, test layout, Dockerfile, Helm chart and GitLab CI. Do not copy its package layering (we use hexagonal, D49), PostgreSQL types, Redis/ShedLock-Redis, profile YAML files, OkHttp, `ErrorResponse` envelope, or its `settings.xml` mirror.

## Build and run

```bash
cd backend
./mvnw clean verify                      # unit tests + Modulith/ArchUnit boundary tests + JaCoCo gate
./mvnw verify -Dintegration=true         # + *IT on Testcontainers Oracle Free (Docker required)
ci/scan-dependencies.sh                  # Trivy scan of the runtime dependencies (Docker + network; CI runs the same script)
./mvnw spring-boot:run                   # reads ../config/application.properties (D77, D78); real values via --spring.config.additional-location
cd ../deploy && docker compose up -d     # local Oracle Free only (needs deploy/.env); the app runs on the host
java deploy/fake/FakeServices.java       # fake external services on :8089 (config: copy deploy/application.local.example.properties)
cd ui && npm install && npm start        # the public UI (agency, customer) on :4200, /api proxied to :8080 (ui/README.md); npm run start:bank for the bank UI on :4300; npm test; npm run lint; npm run e2e
bash deploy/seed/seed-demo.sh           # demo requests in every status through the real API (needs the app, the fakes and deploy/oracle/seed_agency.sql)
```

Layout on disk: `backend/` (Maven project), `backend/db/dba` and `backend/db/undo` (DBA scripts), `deploy/` (local Oracle compose, fake services, WireMock stubs, `vm/` systemd unit and server properties for D55), `docs/` (architecture, OpenAPI), `.github/workflows/ci.yml`.

## Git

Commit after each completed step with a short imperative subject (`request: ownership lock and NOWAIT`). The remote is `https://github.com/Mahmirba/AsanZeman.git` (reset it with `git remote set-url origin …` if it reverts to the old name). Commit messages end with the `Co-Authored-By` and `Claude-Session` trailers the session provides.
