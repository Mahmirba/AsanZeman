# Deployment and operations runbook

For the runtime decided in D55 and D83: a WAR in Tomcat 11 on VMs (it also starts on its own with `java -jar`), in two parts (D59) each behind its own reverse proxy, against one Oracle database.
Items marked **To agree** are proposals that need the ops team's or the DBA's answer.

## 1. What runs where

The system is deployed as **two parts** (D59): the **bank part** on the intranet (branch and admin users) and the **public
part** reached from the DMZ (agencies and customers). Both run the **same jar**; the configuration key `azs.api.part`
decides which part a VM serves. Each part has its own UI build, its own reverse proxy and its own VMs, and both share one
Oracle database.

```
                 intranet                                              DMZ
 branch / admin users                                    agencies / customers
        │ HTTPS                                                 │ HTTPS
        ▼                                                       ▼
 bank reverse proxy                                     public reverse proxy
  ├─ /      the bank UI (ui/dist/bank)                   ├─ /      the public UI (ui/dist/public)
  └─ /api ► BANK VMs, port 8080                          └─ /api ► PUBLIC VMs, port 8080
            azs.api.part=BANK                                      azs.api.part=PUBLIC
                  │                                                      │
                  └──────────────► Oracle (schema ASANZEMAN) ◄─────────────────┘
                                   bank services: Yaghut, AAA, Notifier, ARcaptcha, API gateway
 monitoring ──► port 8081 on every VM of both parts
```

| | Bank part | Public part |
|---|---|---|
| Who uses it | branch users and admins | travel agencies and customers |
| Network | intranet only | reached from the DMZ |
| `azs.api.part` | `BANK` | `PUBLIC` |
| REST API it serves | `/api/auth/bank/login`, `/api/branch/**`, `/api/admin/**` | `/api/auth/agency/login`, `/api/auth/customer/**`, `/api/agency/**`, `/api/customer/**` |
| Both also serve | `/api/auth/refresh`, `/api/auth/logout` | the same |
| Refresh tokens it accepts | BRANCH and ADMIN | AGENCY (a customer session has none, D7) |
| UI | `ui/dist/bank` | `ui/dist/public` |

* Any other path is a **404** in that part, so a DMZ-facing VM serves no bank endpoint at all. **Never run `ALL` in
  production**: it is the development and test default and serves both parts.
* The application keeps **no state on the VM**: sessions, locks, the SMS outbox and job locks are all in Oracle. A VM can be
  rebuilt from the jar and its configuration file.
* **Two or more VMs per part** may run at once. The scheduled jobs run **only on the bank part's VMs** (D60), each on one
  of them at a time (ShedLock, D41), so no VM is "the primary". A public VM runs no job.
* Every VM of **both** parts needs the same **JWT key pair**; it is inside the jar (`jwt/private-key.pem`, `jwt/public-key.pem`, D78), so both parts run the same build. A token from one part reaches no
  endpoint of the other, because those endpoints do not exist there, and a refresh token is refused outside its own part.
* Every VM needs correct time (NTP). Token expiry uses the VM's clock; job locks use the database's.

## 2. A server

| What | Where |
|---|---|
| The application | `backend/target/asanzeman.war`, which `./mvnw verify` builds (D83). In **Tomcat 11** (the operations setup, section 2.2) it is `$CATALINA_BASE/webapps/ROOT.war`; without Tomcat it is `/opt/asanzeman/asanzeman.war`, started by the unit below with `java -jar` |
| Its configuration | **one file**, `/etc/asanzeman/application.properties`, owner `asanzeman`, mode `600`, named by the environment variable **`ASANZEMAN_CONFIG`** (D84; set in the unit and in Tomcat's `setenv.sh`). Template: `config/application.properties` (repository root). It holds only what differs per server; everything else is built into the war (`asanzeman-defaults.properties`), and any of those keys can be overridden by adding it to the file |
| Java options | `/etc/asanzeman/java.env`, optional (`JAVA_OPTS=-Xmx...`) |
| The service | `deploy/vm/asanzeman.service` (systemd; **To agree:** the servers' operating system) |
| Logs | standard output, one JSON line each (ECS format): the journal, or whatever collects it |
| The UI | static files, served by the part's web server (section 2.1), not by the jar |

The jar, the unit and the configuration template are the same in both parts. Between a BANK and a PUBLIC VM, only
`azs.api.part`, the proxy addresses (`server.tomcat.remoteip.internal-proxies`) and the secrets differ: each part needs
only its own (D60, section 3), and the other part's stay `CHANGE_ME`.

Needs Java **26** with `--enable-preview` (D9: not an LTS release, so ops must be able to install and patch it).
Ports: **8080** to the part's own proxy only, **8081** to the monitoring system and the proxy's health probe only
(`docs/ops-settings.md`).

Network, by part. The scheduled jobs run only on the bank VMs (D60), so the bank part also needs Yaghut (the nightly
branch sync, with the technical account) and the Notifier (the SMS outbox):

| Service | Bank VMs | Public VMs |
|---|---|---|
| Oracle | everything | everything |
| AAA | bank login (D33) | no |
| API gateway | personnelInfo at bank login | the nine inquiries |
| ARcaptcha | bank login | agency and customer logins |
| Yaghut | the branch sync job (technical account) | agency login and customer data (the agency's session), the customer's deposits (technical account, D72) |
| Notifier | the SMS outbox job | the customer's OTP |

### 2.1 The UI

`npm ci && npm run build` in `ui/` writes the two apps, built for the site root (`<base href="/">`):

* `ui/dist/public/browser/`: the agency and customer panels, for the public part
* `ui/dist/bank/browser/`: the branch and admin panels, for the bank part

Each part's web server (**To agree:** the reverse proxy itself or a web server behind it) must:

1. Serve the files of its own app at `/`, and answer any other path that is not a file with `index.html`, because the
   apps route in the browser (`/requests`, `/customer/login`, `/admin/agencies`).
2. Forward `/api/` to its own part's VMs, on the **same host name** as the UI. The apps call `/api` on the address they
   were loaded from: there is no CORS and no cookie (D5, D7).
3. Send `index.html` with `Cache-Control: no-cache`. The other files have a content hash in their names and can be cached
   for a long time.

The bank app must never be published on the public proxy: it would only show the bank login, since the public part has
no bank endpoint, but it does not belong in the DMZ.

### 2.2 Tomcat 11 (D83, the operations setup)

One Tomcat 11 on Java 26 per VM, running only Asan Zeman; a BANK VM and a PUBLIC VM differ only in their
`/etc/asanzeman/application.properties`, as above.

1. **Java and options**: copy `deploy/tomcat/setenv.sh` to `$CATALINA_BASE/bin/setenv.sh`. It sets Java 26,
   `--enable-preview` (without it Tomcat cannot load the application) and `ASANZEMAN_CONFIG`, the configuration
   file (D84). The application stops at start, with a message saying so, if it does not find it.
2. **`conf/server.xml`**: apply `deploy/tomcat/server.xml.snippet`: the connector on 8080 with virtual threads, and the
   `RemoteIpValve` with the proxy's addresses. In Tomcat these replace the `server.*` settings
   (`server.tomcat.remoteip.internal-proxies` and the built-in `server.shutdown`), which only apply to `java -jar`.
3. **Install**: remove `webapps/ROOT`, `docs`, `examples`, `manager` and `host-manager`, then copy `asanzeman.war` as
   **`webapps/ROOT.war`**, so the addresses stay `/api/...`, `/actuator/health`, `/swagger-ui.html` and the UI's
   `apiUrl: '/api'` needs no change. (Installed as `asanzeman.war` everything moves under `/asanzeman/`.)
4. **Start and check**: `bin/startup.sh`; `logs/catalina.out` has the `ASAN ZEMAN IS READY` line, with the addresses.
5. **Health and metrics move to port 8080** (`/actuator/health`, `/actuator/prometheus`): Tomcat owns the ports, so the
   application cannot open 8081, and it ignores `management.server.port` there. Point the monitoring system and the
   proxy's health probe at 8080, and **let the proxy forward only `/api/`** (and `/swagger-ui`, `/v3/api-docs` where the
   docs are wanted): `/actuator/prometheus` answers without a token, so it must not be reachable through the proxy,
   least of all in the DMZ.
6. **A release**: stop Tomcat, replace `webapps/ROOT.war` (remove the unpacked `webapps/ROOT/`), start it. The
   migrations run at start as before (section 4).

## 3. First installation

1. DBA: create the schemas and accounts, `db/dba/01_create_schemas.sql`; then follow section 4 for the tables.
2. Generate the bank's own JWT key pair once, in the bank's repository (D78):
   `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out private-key.pem` and
   `openssl pkey -in private-key.pem -pubout -out public-key.pem`, then replace the two files in
   `backend/src/main/resources/jwt/` and commit them there. The pair travels inside the jar; there is no key setting.
   Never push the bank's pair to a shared repository: whoever reads it can sign tokens.
3. Fill in the configuration file, once per part: `azs.api.part=BANK` for the bank VMs and `PUBLIC` for the public VMs,
   each part's own proxy addresses, and the secrets **of that part only** (D60). A secret the part uses that is left as
   `CHANGE_ME` stops the application from starting and names the key; the other part's secrets are not checked and stay
   `CHANGE_ME`. **Do not copy the bank-only secrets to the public VMs.**

   | Secrets | Bank VMs | Public VMs |
   |---|---|---|
   | datasource password, JWT key pair, API gateway, Yaghut base URL and technical account (`yaghut.technical-user.*`, D72), Notifier | yes | yes |
   | `azs.aaa.*`, `personnel-info.*`, `arcaptcha.bank.*` | yes | **no** |
   | `azs.arcaptcha.agency.*`, `arcaptcha.customer.*`, `inquiry.*` | no | yes |
4. Install the war, the filled-in configuration file (as `/etc/asanzeman/application.properties`) and the unit (or
   Tomcat, section 2.2) on every VM of both parts, and start the service. Check on each VM:
   * the log has one `ASAN ZEMAN IS READY` line with the addresses, the database and the schema (D80); a start that
     failed never writes it, and the cause is in the lines before it;
   * `curl -s localhost:8081/actuator/health` answers `{"status":"UP"}`;
   * the VM serves its own part and not the other (section 7.1).
   * The Swagger page is `http://<vm>:8080/swagger-ui.html`, the JSON `/v3/api-docs` (D80). They are open without a
     token while `springdoc.api-docs.enabled=true`; set it to `false` in `/etc/asanzeman/application.properties` to
     turn them off on a part where nobody may read them. Add `spring.main.banner-mode=off` there too if the log
     collector accepts only JSON lines.
   * A user who reports an error can quote its `correlationId` (in every error body); search the log for it.
   * Yaghut has two addresses on the same host (D82):
     `azs.yaghut.thirdparty-base-url=https://<host>/saman` (third-party login and the business calls) and
     `azs.yaghut.mobilet-base-url=https://<host>/samanIB` (mobilet login of agencies). A
     `NoResourceFoundException` from Yaghut means one of them lacks its context path.
   * If a UI is published on another address than the API (its `environment.ts` has a full `apiUrl`), list that
     address in `azs.cors.allowed-origins` (D81), e.g. `https://panel.bank.ir`; otherwise the browser blocks its calls.
5. Load the branches: the nightly job does it at 02:00, or when the first **bank** VM starts with the table empty (D32).
   A public VM does not load them, so start the bank part first.
6. Add the agencies through the admin API of the **bank part** (`POST /api/admin/agencies`) and set the rejection reasons.
7. Point each part's proxy at port 8080 of its own VMs only, with the health probe on 8081, and set
   `server.tomcat.remoteip.internal-proxies` on those VMs to that proxy's addresses.
8. Publish each part's UI (section 2.1): the bank build behind the bank proxy, the public build behind the public proxy.

## 4. The database

**In the bank: one account, `ASANZEMAN`, which owns the schema (D75).** No other schema or user can be created there, so:

* The application connects as `ASANZEMAN` and its tables are in that schema (`azs.db.schema=ASANZEMAN`). The SQL is not
  schema-qualified; every connection starts with `ALTER SESSION SET CURRENT_SCHEMA`.
* The account needs, in its own schema: `CREATE SESSION`, `CREATE TABLE`, `CREATE SEQUENCE`, `CREATE TRIGGER` and a quota
  on its tablespace (indexes come with owning the tables). No `*ANY*` right. `db/dba/01` and `03` are not used.
* Flyway runs in the application at start (`spring.flyway.enabled=true`): the first server to start applies a new
  migration under Flyway's lock, and the others wait for it. The DBA still reviews every new `V*.sql` before the release.
* The audit log stays append-only through the trigger `trg_audit_log_append_only` (created by V001), which refuses every
  UPDATE and DELETE on `AUDIT_LOG`, the owner's included (plan 6-5). It is weaker than grants: the owner could drop or
  disable the trigger, so the DBA should audit DDL on the account.

**Where the DBA can create schemas: two accounts**, so that the application cannot change the schema or the audit log:

* **The migration account** (DBA-owned) has the DDL rights and applies the Flyway scripts. It is never used by the application.
* **`AZS_APP`**, the runtime account, has data rights only: `db/dba/03_runtime_grants.sql` gives it SELECT/INSERT/UPDATE/DELETE on
  the tables and **INSERT only** on `AZS.AUDIT_LOG`, and removes the development account's `*ANY TABLE` rights.
  Checked on the development database: the application ran as that account (logins, audit, tokens, the scheduled jobs) with no
  privilege error, and it cannot drop a table or read, change or delete the audit log.

For every release that has migrations (the scripts are `backend/src/main/resources/db/migration/oracle/V*.sql`, also inside the jar):

1. The DBA reviews the new `V*.sql` files.
2. In the maintenance window, with the Flyway command line and the migration account: `flyway validate`, then `flyway migrate`
   (locations as the files, schema and default schema `AZS`, and `azs.db.schema=AZS` in the application).
3. Run `db/dba/03_runtime_grants.sql AZS_APP` again, so a new table gets its grants.
4. `flyway info` shows every script as applied.

With `spring.flyway.enabled=false` the application does not check the schema version at startup, so step 4 matters.
**To agree:** the DBA's own change process, and the migration account's name.
Until the first deployment that keeps data, the schema is one migration, `V001__schema.sql`, and every change edits it (D62): an existing database is dropped with `db/undo/U001__schema.sql` and built again, so it loses its data. After that first deployment, migrations are forward-fix only (D20); a risky one has a hand-written undo script in `db/undo/`, run by the DBA.

## 5. A release

Both versions run against the same database while a release rolls, so a migration must work for the old and the new jar
(add first, remove in a later release).

Release **both parts together**, with the same jar and the UI builds made from the same commit. The two parts share the
database and the tokens' signing key, so they must not stay on different versions longer than the rollout takes.

1. Database steps from section 4, if the release has migrations.
2. For each VM in turn, the bank part's VMs first, then the public part's: take it out of its proxy;
   `systemctl stop asanzeman` (requests in flight finish, up to 30 s: Spring's graceful-shutdown wait); replace the war
   (the configuration file stays; add a key only if the release notes name a new per-server setting); `systemctl start asanzeman`; wait for `:8081/actuator/health` to be `UP`; check its part (section 7.1); put it back in
   its proxy. Keep at least one VM of each part in its proxy the whole time; on the bank part this also keeps the
   scheduled jobs running.
3. Replace each part's UI files with the new build. Put `index.html` last, so a browser never loads an `index.html` whose
   other files are not there yet.
4. Smoke test through each proxy: on the bank part, log in as a branch user and open the branch inbox; on the public
   part, log in as an agency and open the request list, then sign in as a customer.
5. Watch the logs (section 7) for a few minutes.

The bank part goes first because only branch staff use it: a problem shows up there before it reaches the agencies and
customers.

**Rollback:** the same steps with the previous jar and the previous UI builds, for both parts. A migration is not undone
by this (forward-fix, D20); that is why it has to suit both versions.

## 6. Backups and recovery (plan 8-5)

* Oracle is backed up by the DBA: a full backup every night at 02:00 with RMAN, archive logs shipped to a standby.
  **Targets: RTO 2 hours, RPO 15 minutes.** Test a restore every three months.
* The application has nothing to restore. After losing a VM, install the jar and the configuration file on a new one (section 2).
* After a database restore, check the nightly jobs: the outbox holds SMS messages that may have been sent or not; the
  dispatcher resends the pending ones.

## 7. What to watch

Scrape `:8081/actuator/prometheus`. Metrics: `azs_requests{type,status}` (requests per state), `azs_run` (UC-09 time;
targets P50 8 s, P95 15 s, P99 25 s), `azs_otp_sent`, `hikaricp_connections_*`, and the HTTP metrics.

Log lines that need a person (they are written at ERROR):

| Log text | Meaning |
|---|---|
| `Refusing to start: ... CHANGE_ME` | a secret is not set in the configuration file |
| `branch integrity:` | the branch table has a cycle, a chain, or a closed branch with no replacement |
| `ARcaptcha configuration error` | the ARcaptcha keys are wrong; logins fail |
| `gateway token request refused` | the API gateway's client id or secret is wrong; the inquiries fail |
| `SMS centre refuses our credentials` | the Notifier account is wrong; SMS messages wait |
| `refused by the SMS centre, dead-lettered` | one SMS was rejected for good (a bad number) |
| `could not be rejected` | the 7-day rule failed for one request; the others went on |

Keep the statistics on the `REQUEST` table fresh (`docs/performance.md`): with stale ones the same load went from a 0.05 s to a 13 s P95 and requests failed.

### 7.1 Which part a VM serves

After every start, check on the VM itself that it serves its own part and not the other one. The check sends an empty
body, so it logs nobody in and calls no bank service. A login that exists rejects the body (**400**); a login of the
other part does not exist (**404**):

```sh
login() { curl -s -o /dev/null -w "%{http_code}" -X POST -H 'Content-Type: application/json' -d '{}' "localhost:8080/api/auth/$1/login"; }
echo "bank $(login bank)  agency $(login agency)  customer $(login customer)"
```

| Part | Expected answer |
|---|---|
| BANK | `bank 400  agency 404  customer 404` |
| PUBLIC | `bank 404  agency 400  customer 400` |

Any other answer means a wrong `azs.api.part`: take the VM out of its proxy. A VM that answers `400` everywhere is running
`ALL`, which serves both parts and must not run in production.

Use the login paths for this check, not the other endpoints: without a token, an endpoint the part does not have answers
**401**, like any protected endpoint, because the token is checked first. It is still not served: with a valid token it
answers 404.

## 8. Open points

* The servers' operating system, and whether Java 26 can be installed on them.
* Both proxies' addresses (bank and public), and that each overwrites `X-Forwarded-For`.
* **Who serves the UI files** in each part (the reverse proxy itself, or a web server behind it), and the host names. The
  plan's §1 placed the agency panel under a path (`/agencies`); the public app is built for the site root and routes the
  agency under `/` and the customer under `/customer`. A path prefix means building with `--base-href` and routing `/api`
  on the same host.
* The DBA's change process and the migration account.
* Training material for branch users on the manual steps in Farangin (Phase 10).
* The first real run of the plan's exit check: production deployment checklist signed off.
