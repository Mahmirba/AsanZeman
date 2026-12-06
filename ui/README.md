# AsanZeman UI

The Angular 22 front end of AsanZeman (آسان ضمان). It was generated with the **sbui** design system and is built
only from its public `@sbui/*` packages (never deep imports, never copied library code). Decisions **D57**, **D58** and **D59** in `../plan.md`.

The workspace holds **two apps** that build and deploy on their own (D59), because the bank panel is intranet-only and the
other two are reached from the DMZ:

| Project | What | Dev server |
|---|---|---|
| `projects/public` | the **agency panel** and the **customer panel** (`/customer`), one app with separate sign-in pages | `:4200` |
| `projects/bank` | the **bank panel**: branch users and admins | `:4300` |
| `projects/shared` | helpers both use, imported as `@asanzeman/shared/...`: dates, amounts, errors, the API types, the styles | - |

## Run

The backend (`:8080`), Oracle and the fake bank services must be running (see `../CLAUDE.md`, "Build and run").

```bash
npm install
npm start            # the public app on http://localhost:4200 - /api is proxied to the backend (proxy.conf.json), so no CORS change
npm run start:bank   # the bank app on http://localhost:4300
npm test             # unit and rendered-component tests of both apps (Vitest)
npm run build        # both apps, to dist/public and dist/bank
npm run lint         # ESLint (angular-eslint) over both apps and the shared library: TypeScript and templates, with the accessibility rules
npm run api:types    # regenerate projects/shared/src/api/schema.ts from ../docs/api/openapi.yaml
npm run e2e          # real-browser checks of the agency and customer flows (needs the whole stack and Edge or Chrome)
npm run e2e:bank     # real-browser checks of the bank panel (needs the whole stack and `npm run start:bank`)
```

Any username with the password `x` signs in as the demo agency against the fake services (the password `wrong` is
refused on purpose). In the bank app any username signs in too: a name with `admin` in it is an Admin, any other a
Branch user of branch 0123. `BROWSER_PATH` and `UI_URL` configure `npm run e2e` (`BANK_URL` for `e2e:bank`);
screenshots go to `e2e/out/`. `e2e:bank` registers and completes three requests over REST before it opens the
browser, so every run starts from fresh requests in `PENDING_BRANCH_REVIEW`.

The `@sbui/*` packages are not on a registry yet, so their tarballs are vendored in `vendor/sbui/` and referenced with
`file:` paths in `package.json`.

## The agency panel (`/requests`)

| Screen | What it does |
|---|---|
| Sign in | `POST /auth/agency/login` with an ARcaptcha token; refresh and logout; no cookies (D5, D7) |
| Request list | Filters (tracking code, name, national code, customer number, type, Jalali date range), paging, the server-built file, and the grid's pinned operations column |
| Register a request | A modal over the list: customer lookup, branch autocomplete, amount, due date, up to 5 companions (D52) |
| Request details | A modal over the list: facts, companions, and cancel / revoke with a confirmation (D11) |
| Header | The agency's name and code from `GET /agency/profile`, and sign out |

## The customer panel (`/customer`)

Sign in with a bank user name and password (a customer's national code against the fake services), then the SMS code (`1234`
against the fake Notifier). Against the fakes, customer `1000000011` passes every inquiry and `1000000214` is on the blacklist.

| Screen | What it does |
|---|---|
| Sign in | Two steps: `POST /auth/customer/login` (password, ARcaptcha) then `POST /auth/customer/otp/verify` (the 4-digit code, with a countdown). One 30-minute token, **no refresh token** (D7, D53): a 401 ends the session |
| My requests | `GET /customer/requests`; the contract has no paging, so the grid pages on screen |
| Request and inquiries | A modal over the list: facts, companions, and while the request waits (`REGISTERED_AT_AGENCY`) the inquiries (start, poll, the nine results, the decision: proceed / blocked, nobody rejected / rejected), then the collateral (cash share, deposits for cash and pledge, the backend's calculation) and sending the request to the branch |

The role in the token picks the menu, the sign-in path and the home page; a user of one panel who opens the other's URL is
sent to their own.

## Rules this code follows

- **sbui page rules**: `main.page` with a `PageHeader` (title, description, breadcrumbs), the layout tokens
  (`--sbui-*`), logical CSS properties for RTL, and one heading per page.
- **Persian only**: no English word in anything a user reads. The grid library falls back to English labels it is not
  given, so every grid label is set in `requests.page.ts`. Data from the bank's services is shown as it comes.
- **Add and view in modals**: opening or adding from a grid never leaves the list (`register-request.dialog.ts`,
  `request-details.dialog.ts`); the dialogs use the `modal-dialog` blocks in `projects/shared/styles.css` (header, scrolling body,
  fixed buttons).
- **Dates**: the sbui date picker reports `{ iso, display }`, not a string; use `shared/day.ts` (`pickedDay`). Days go
  to the API as Jalali `yyyy/MM/dd` (`shared/jalali.ts`).
- **Amounts** (rials): grouped by thousands everywhere (`shared/amount.ts`); the amount field groups while typing
  (`shared/thousands.directive.ts`) and accepts any digit script. The limit is what a JSON number holds exactly
  (`9,007,199,254,740,991`).
- **Errors**: the backend answers RFC 7807 problems with a Persian `detail`; screens show it (`shared/problem.ts`).
- **Grids**: cells never wrap; a wide table scrolls sideways in the grid's own scroller while the last (operations)
  column stays pinned.

## Known gaps

- **ARcaptcha**: `projects/shared/src/auth/arcaptcha.ts` sends a fixed development token, which the fake
  backend accepts. Production needs the bank's ARcaptcha widget and the site key for the agency panel.
- A customer who comes back to a request after the inquiries passed starts them again (a passed inquiry is reused for an hour): the deposits are only offered after a passing run, so the panel does not read them speculatively.
- The file export is built by the backend (its column titles and file format are the backend's).

Durable generation metadata is in `.sbui/manifest.json`.
