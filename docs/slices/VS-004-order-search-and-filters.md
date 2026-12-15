# VS-004: Order search and filters (example)

Status: see [`INDEX.md`](INDEX.md) (not copied here). Owner: `product-owner`. EXAMPLE DATA (invented "Acme Orders" domain).

## Goal

A user of the orders list can narrow it down by criteria and find an order without paging through everything.

## Grounding

| Claim | Source (chunk id or record id) |
|-------|--------------------------------|
| An order has a lifecycle status, a customer, a total and one currency | `BC-001`, `BC-005` |
| Money is `numeric(18,2)` plus a currency code | `OD-001` |
| List endpoints take `page` and `pageSize`, clamp to a configured maximum | `src/Api/CLAUDE.md` (Pagination convention; not a KB record) |

Decided 2026-11-19: filters are status, created-date range and customer name, no amount filter (`BQ-003`, `OD-002`); customer name is a case-insensitive substring match (`BQ-004`, `OD-003`); order statuses are aligned to BC-001 in follow-up `VS-005` (`TQ-003`, `OD-004`).

Decided 2026-11-20 (the nine earlier non-blocking questions, now answered): sort order `BQ-005` (`OD-010`), visibility `BQ-006` (`OD-011`), the amount filter stays deferred `TQ-004` (`OD-015`), typed-binding problem details for `page`/`pageSize` `TQ-005` (`OD-016`), container locale for case folding `TQ-006` (`OD-017`); from the R1 review: search cost `TQ-007` (`OD-018`), customer name in URLs `BQ-008` (`OD-012`), error-key casing `TQ-008` (`OD-019`), NUL in create `TQ-009` (`OD-020`); the R2 input rules `TQ-011` (`OD-021`); from the follow-up PR review: query cost bounds `TQ-015` (`OD-025`), rate-limit partition claim `TQ-013` (`OD-026`), where log redaction is enforced `TQ-014` (`OD-027`). The code that these decisions require (`OD-011`, `OD-016`, `OD-018`, `OD-019`, `OD-020`) landed in the slice follow-up PR (2026-11-20): named policy, string-parsed paging, rate limit and command timeout, camelCase keys, NUL rejection.

## Acceptance criteria

| # | Given / when / then | Test |
|---|---------------------|------|
| 1 | Given orders exist, when `GET /api/orders` is called with no filter, then the response equals the VS-001 list (same order, paging, total) | integration |
| 2 | Given a filter that matches nothing, when listed, then 200 with empty `items` and `totalCount` 0 | integration |
| 3 | Given several filters, when combined, then only orders matching all of them are returned (assumption, see readiness S2) | unit + integration |
| 4 | Given a filter, when paged, then `totalCount` counts the filtered set and `pageSize` is clamped as in VS-001 | integration |
| 5 | Given an invalid filter value (unparseable date, from after to, a customer name over the limit or containing the NUL character such as `customerName=%00`, unknown status), then 400 problem details | integration |
| 6 | Given no credentials, then 401 (group auth inherited) | integration |
| 7 | R1: given orders created on different dates, when a created-date range (from, to, both optional) is given, then only orders created in the range are returned, bounds inclusive | unit + integration |
| 8 | R1: given a customer-name text, when searched, then orders whose name contains it, ignoring case, are returned (`OD-003`); special characters are matched literally; a name containing the NUL character is rejected with a 400 (see criterion 5) | unit + integration |
| 9 | R2: given a status, when filtered, then only orders in that state, one of the five built BC-001 states, are returned. The filter is one exact value, as answered by `BQ-003` option 1 ("exact match, one value", decided in `OD-002`). Input rules, decided in `OD-021` (`TQ-011`; the KB is silent, behaviour as built): the value is lowercase and case-sensitive, as the API emits it, so `PAID` gives 400; surrounding whitespace is trimmed (`" paid "` matches `paid`); an empty or blank value means no status filter. A repeated or comma-joined value and the old values `open` and `cancelled` give 400 problem details keyed `status`, listing the allowed values and never echoing the input (needs `VS-005`) | unit + integration |
| 10 | R3: given the user opens the orders screen, when it loads, then one `GET /api/orders` is sent with `page=1`, no filter parameter and no `pageSize` (the server default applies); the loading state shows until it answers; the rows appear in the order the API returns them (newest first, `OD-010`; the screen does not sort) | component |
| 11 | R3: given the screen, then it offers exactly the three filters of `OD-002`, each with a visible label: customer name (text), status (a choice of "all" plus `draft`, `placed`, `paid`, `shipped`, `closed`, sent as the API expects them, lowercase, `OD-021`) and created from and created to (date inputs); there is no amount filter (`OD-002`, `OD-015`), no sort control (`OD-010`) and no `cancelled` choice until the cancellation feature exists (`OD-013`) | component |
| 12 | R3: given values in the filter controls, when the user submits (the search button, or Enter in a field), then exactly one request is sent with `page=1` and only the non-blank values as `customerName`, `status`, `createdFrom` and `createdTo`, dates as `yyyy-MM-dd` (`OD-005`); typing or changing a control sends nothing until submit (working assumption WA-1); the screen filters and sorts nothing itself, so the AND combination (criterion 3) and the count come from the server. [Clarified 2026-11-28, P-1, S2b, owner delegation: "Enter in a field" covers the text and date inputs; a native `select` does not submit on Enter in every browser, so the status filter is applied with Search orders or Enter in another field] [Clarified 2026-11-28, P-5, R3 design review DR-6, owner delegation: exactly one request is sent on submit, except when a date input reports `validity.badInput` (`BQ-013`), when none is sent] | component + service |
| 13 | R3: given a response with items, then the data state shows one row per order with customer name, total, status and created time in UTC, and the column header and the date input labels say UTC (`BQ-012`, answered; the created column itself is a design choice, WA-11); text from the API is rendered escaped; the number of matching orders (`totalCount`) is shown. [Clarified 2026-11-28, P-3, S2b, owner delegation: the total is shown with two fraction digits (`BC-005`) and `en-US` grouping (a design choice, P-3), still with no currency (WA-10)] [Clarified 2026-11-29, VS-001 analysis, owner delegation: "no currency" holds only until [VS-001](VS-001-orders-create-and-list.md) rung R2 merges. From then the order has a currency (`BQ-017`) and the list shows it with the total (VS-001 criterion 32); the same applies to every other place in this spec that says the total has no currency] | component |
| 14 | R3: given a request in flight, then the loading state shows with `role="status"`; given a new request starts before the older one answers, then the answer of the older request is ignored and the screen shows the newest | component |
| 15 | R3: given no filter is applied and the API returns no items with `totalCount` 0, then the empty state says there are no orders yet (the text `No orders yet.` of the current component) | component |
| 16 | R3: given at least one filter is applied and the API returns no items with `totalCount` 0 (criterion 2), then the empty state says that no order matches the filters and offers the clear-filters action; it does not say `No orders yet.` | component |
| 17 | R3: given a 400 problem response whose `errors` has the key `customerName`, `status`, `createdFrom` or `createdTo` (criterion 5; camelCase keys, `OD-019`), then each message is shown next to its field and linked to it for assistive technology (`aria-describedby`), the entered values are kept, and no results are shown as if the rejected filter had been applied; the text is the server's message, rendered as text, and the screen adds no length, minimum-length (`TQ-017`) or date-order rule of its own | component |
| 18 | R3: given a 400 whose `errors` has the key `page` or `pageSize` (for example `page must be at most 1000.` above `Orders:MaxPageNumber`, `OD-025`, `OD-030`) or any other key, or a 400 body without an `errors` object, then a message is shown in an alert (the server's text when there is one, else `Orders could not be loaded.`), the rows and page number shown before stay, and the screen does not hard-code the cap | component |
| 19 | R3: given a 429 (per-user limit or concurrent-request limit, `OD-018`, `OD-029`), then an error state says that too many requests were made; when the `Retry-After` header is present its seconds are shown, when it is absent (the concurrency 429 has none, `OD-029`) the message has no number; a try-again action is offered, nothing is retried automatically, and the typed filters are kept | component |
| 20 | R3: given a 503 (database timeout, `OD-025`, or pool wait, `OD-030`, with the `Retry-After` of `OD-029`) with or without `Retry-After`, then an error state says the service is temporarily unavailable, shows the seconds when the header is present, offers a try-again action, retries nothing automatically and keeps the typed filters; the text is the screen's own, not the API's `detail` | component |
| 21 | R3: given a 401 (no or invalid token; the default `AUTH_TOKEN` yields none, `TQ-024`), then the screen shows an error state that says the user is not signed in, with no data and no automatic retry; there is no sign-in flow in R3 | component |
| 22 | R3: given a 403 (not producible today: the `orders` policy only requires an authenticated user, `OD-011`; this guards the role seam), then the screen shows an error state that says the user may not see orders, with no data | component |
| 23 | R3: given any other failure (500, network error, a body that is not a page response), then the error state shows `Orders could not be loaded.` with a try-again action and never the server's text | component |
| 24 | R3: given an error state with a try-again action, when the user activates it, then the same request (same applied filters and page) is sent once and the loading state shows | component |
| 25 | R3: given a page response, then the paging control shows the position computed from the response (`page`, `pageSize`, `totalCount`, for example "Page 2 of 5"); Previous is disabled on page 1; Next is disabled when `page * pageSize >= totalCount`; Previous and Next request page minus 1 and plus 1 with the query of the page currently shown (its filters), never with edits typed but not submitted; the screen sends no `pageSize` and has no page-size choice (working assumption WA-5). [Clarified 2026-11-28, P-2, S2b, owner delegation: "disabled" for Previous and Next means `aria-disabled="true"`; the button stays focusable and activating it sends nothing; tests assert `aria-disabled`, not the `disabled` property] [Clarified 2026-11-28, R3 design review DR-2, owner delegation: "with the applied filters" now reads "with the query of the page currently shown". While a submit is still loading over the shown rows, Next or Previous sends the shown filters at the shown page plus or minus 1, and that request supersedes the submit (the newest request wins, criterion 14)] | component |
| 26 | R3: given a response with no items, `totalCount` above 0 and `page` above 1, then the screen says there are no orders on this page and offers a way back to page 1 | component |
| 27 | R3: given the user submits changed filters while on page 3, then the request is for `page=1` and the applied filters become the submitted values. [Added 2026-11-28, R3 design review DR-3, owner delegation: if the server rejects the request with a 400, the applied filters go back to the query of the page currently shown, the last successful one] | component |
| 28 | R3: given a filter is typed or applied, when the user chooses clear filters, then every control is blank, the applied filters are none and exactly one request is sent with `page=1` and no filter parameter; the action is shown only while a filter is typed or applied | component |
| 29 | R3: given the user types a customer name and searches, then the name is sent only as the `customerName` query parameter of the API call; it is never written to the page URL, `localStorage`, `sessionStorage`, a cookie, the console or any client log or telemetry; a reload starts with no filter (`BQ-010`, answered; URL and state persistence is deferred, WA-2). [Added 2026-11-28, R3 security review SEC-001 and SEC-002, owner delegation: the name is also kept out of the browser HTTP cache (the request is sent with `cache: 'no-store'`, and the API answers `Cache-Control: no-store`, `TQ-025`). "The console" means console output written by the app; the browser's own network logging, the network panel and Resource Timing entries hold the API request URL and are an accepted residual, as `BQ-010` accepts the GET] [Updated 2026-11-28, review round 2 (R2-4): the residual cites `BQ-010` (residual accepted by the privacy owner, 2026-11-28, under the delegation)] [Updated 2026-11-28, local AI review round 2: the accepted residual is the accepted-risk record `OD-037`] | component (spies on storage and console) + service + integration + review |
| 30 | R3: given the API client, then the base URL comes from `API_BASE_URL` (no literal), the parameter names are exactly `page`, `customerName`, `status`, `createdFrom` and `createdTo`, blank values are omitted, the types in `models.ts` mirror `Dtos.cs` (`OrderResponse`, `PagedResponse`) and the status choices equal `OrderStatuses.All` (parity check) | service + parity check |
| 31 | R3: given the screen, then it meets the accessibility baseline of the `frontend` skill (WCAG 2.2 AA): a label on every control, keyboard-only use of the form, the paging and the try-again actions, errors announced (`role="alert"`), loading and result count announced politely; focus handling after submit or error, the table caption and status text come from the S2b pass | component (role and label queries) + S2b |

## Scope

In: backend filtering of the existing order list (query parameters; R1, R2), and, from 2026-11-28, the Angular screen for these filters with paging and the error states (R3, `OD-034`: the owner brought the frontend into scope; no new slice, because the backend rungs are merged and R3 ships alone, guide section 4c). Out: amount filter (`OD-002`, `TQ-004`), selectable sorting (`BQ-005`, `OD-010`), per-caller visibility changes (`BQ-006`, `OD-011`), and for R3 a sign-in flow (`TQ-024`), URL and state persistence, a page-size choice and the end-to-end journey (see "R3 Deferred" in the R3 readiness analysis). Deferred: database indexes for the chosen filters, until the filter set is decided and a query shows a need (`OD-018`: a trigram index only on measured need); the redaction configuration of the deployment target (`OD-012`; where it is enforced and verified is `OD-027`). The page cap, the lower timeout default and the 503 on a timeout are decided (`OD-025`) and implemented, as is the rate-limit partition claim requirement (`OD-026`). [Added 2026-11-28, R3 security review: R3 also carries two small backend hardening items, `Cache-Control: no-store` on the `/api/orders` group responses and no JWT error details outside Development (`TQ-025`, answered); they change no endpoint behaviour, status code or body] [Updated 2026-11-28, review round 2: `TQ-025` covers the cache header, `TQ-026` the JWT error details]

## Design

See the readiness analysis S3 below; the R1 design is in "S3 Design: R1 (solution-architect)", the R3 design in "S3 Design (R3)" of the R3 readiness analysis.

| Layer | Change (R1) |
|-------|-------------|
| Data | no schema or model change, no migration; one constant `Order.CustomerNameMaxLength` added to `Order` |
| API | `GET /api/orders` gains optional `createdFrom`, `createdTo`, `customerName`; 400 validation problem details; auth inherited from the group |
| Frontend | R1, R2: none. R3: the Angular screen in `frontend/src/app/features/orders/` (one component with signals, the existing API client, a pure response classifier); design in "S3 Design (R3)" |
| R2 | optional `status` parameter (one BC-001 state, exact, case-sensitive, from `OrderStatuses.All`); 400 `status` error `status must be one of: draft, placed, paid, shipped, closed.`; applied with AND and before the count; no migration, no index (deferred) |
| Ops | none: no new configuration key, no new alarm |
| R3 backend (added 2026-11-28, `TQ-025`, `TQ-026`) | one group-level endpoint filter adds `Cache-Control: no-store` to the `/api/orders` responses (`TQ-025`); `JwtBearerOptions.IncludeErrorDetails` is false outside Development (`TQ-026`); no new configuration key, no contract change beyond the header |

Simplest option chosen: filter the existing `IQueryable` in `OrdersService.ListAsync` before the count. Extra layers, abstractions or config: none beyond one parsed-filter record (`OrderListFilter`), which carries validated values from the endpoint to the service.

## Dependencies

Hard: `VS-001` (all rungs; waived for R1 by `OD-006` and for R2 by `OD-008`; waived for R3 by `OD-035`, answering `BQ-011`); `VS-005` (rung R2 only, the status filter; merged). Soft: none. R3 uses the merged R1 and R2 endpoint behaviour and changes no backend. [Updated 2026-11-28: R3 adds the two backend hardening items of `TQ-025` (response header and JWT error details); it still depends on no unmerged VS-001 work] [Updated 2026-11-28, review round 2: the JWT item is `TQ-026`; `OD-035` (clarified 2026-11-28) covers the parity test and both hardening items]

## Rungs

| Rung | Files | PR |
|------|-------|----|
| Docs | this file, `INDEX.md`, question records (spec and readiness, merged first) | - |
| R1 | date-range and customer-name filters: `src/Api/Features/Orders/` (service, endpoint, DTO), `src/Infrastructure/Persistence` (constant only: `Order.CustomerNameMaxLength` and `OrderConfiguration`), tests | [#5](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/5) (merged) |
| R2 | status filter on the BC-001 states, stacked on `VS-005` (not `Done` yet): `src/Api/Features/Orders/` (`OrderListFilter`, endpoint, service), unit and integration tests in `OrderListFilterTests` and `OrdersSearchTests` | [#9](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/9) (merged with `VS-005`) |
| R3 | Angular screen for the filters, paging and the error states (`OD-034`, design "S3 Design (R3)"): `frontend/src/app/features/orders/` (`models.ts`, `orders-api.service.ts`, `orders-response.ts` (new), `orders.component.ts`, `orders.component.html` (new), `orders.component.css` (new); specs `orders-api.service.spec.ts` (new), `orders-response.spec.ts` (new), `orders.component.spec.ts`), `frontend/src/styles.css` (tokens), `frontend/CLAUDE.md` (one Conventions row), `tests/Api.UnitTests/OrdersFrontendParityTests.cs` (new, criterion 30); backend hardening (added 2026-11-28): `src/Api/Features/Orders/OrdersEndpoints.cs` (group `Cache-Control: no-store` filter, `TQ-025`), `src/Api/Program.cs` (`IncludeErrorDetails`, `TQ-026`), `tests/Api.IntegrationTests/OrdersEndpointsTests.cs` (header tests), `tests/Api.IntegrationTests/HostBehaviourTests.cs` (JWT options test with a container-free factory), `tests/Api.IntegrationTests/ApiFactory.cs` (the container-free Development factory beside `BrokenDatabaseApiFactory`; added 2026-11-28, pre-push gate QG-4 / RD-4) | [#20](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/20) |

## Revision log

| Date | Change |
|------|--------|
| 2026-11-19 | Spec and readiness analysis created (requirements-analyst, trial) |
| 2026-11-19 | Owner answers recorded (`OD-002`, `OD-003`, `OD-004`); slice split into R1 (date range, customer name) and R2 (status filter, after `VS-005`); criteria 7-9 written |
| 2026-11-19 | R1 design added under S3 "S3 Design: R1 (solution-architect)" and the Design table filled; `TQ-005`, `TQ-006` raised (non-blocking); a time-zone BQ returned to the session to record (solution-architect, trial) |
| 2026-11-19 | `BQ-007` recorded and answered (`OD-005`, UTC days), so the date assumption is a recorded decision; `OD-006` records the pickup exception for R1 (requirements-analyst, trial) |
| 2026-11-19 | R1 implemented (date-range and customer-name filters, unit and integration tests); status In progress in `INDEX.md`; rung and PR stay `-` until merge (code-engineer, trial) |
| 2026-11-19 | Review round 1 findings recorded: `TQ-007`, `BQ-008`, `TQ-008`, `TQ-009` (non-blocking), `BQ-006` note and priority P1; R1 files row corrected (requirements-analyst, trial) |
| 2026-11-20 | R2 implemented: `status` filter on the BC-001 states with criterion 9 made precise (exact, case-sensitive, one value, 400 for unknown); stacked on `VS-005`, which is `In progress` (code-engineer; independent review pending) |
| 2026-11-20 | `TQ-011` recorded (non-blocking): input rules of the status filter (case, whitespace, blank), cited by criterion 9 (code-engineer) |
| 2026-11-20 | `OD-008` recorded: the VS-001 dependency rule is waived for R2 and VS-005; R2 still merges after VS-005 (code-engineer) |
| 2026-11-20 | Owner decisions recorded: `BQ-005`, `BQ-006`, `TQ-004` to `TQ-009`, `BQ-008` and `TQ-011` answered as `OD-010` to `OD-012` and `OD-015` to `OD-021` (documentation-curator); the slice code that follows from `OD-011`, `OD-016`, `OD-018`, `OD-019` and `OD-020` is tracked in the slice follow-up PR |
| 2026-11-20 | Follow-up code landed for `OD-011`, `OD-016`, `OD-018`, `OD-019`, `OD-020`: Contract (named policy, string-parsed `page`/`pageSize`, 429 row, camelCase POST keys, NUL rejection), Deferred, Alignment table and the TQ-005, TQ-007, TQ-008, TQ-009 Resolved rows updated; `TQ-013` to `TQ-015` raised (non-blocking) (code-engineer) |
| 2026-11-20 | Security review follow-up: per-user concurrency limit and `Retry-After` on the 503 (`OD-029`), `TQ-016` raised (open, non-blocking: pool size and load test) (code-engineer) |
| 2026-11-20 | `TQ-013` to `TQ-015` answered (`OD-026`, `OD-027`, `OD-025`): Contract (page cap and 400 key, 503 row, new defaults), Deferred, S3 rate-limit row and S5 rows updated; open-question mentions removed (code-engineer, documentation-curator) |
| 2026-11-20 | `TQ-016` answered by `OD-030` from a local 1M-row measurement: `Database:MaxPoolSize` (default 20), `Orders:MaxPageNumber` default 10000 lowered to 1000 (Contract: page cap row and 400 message), trigram index threshold reached, raised as the open non-blocking `TQ-017` (code-engineer, documentation-curator) |
| 2026-11-27 | Result types updated to TypedResults per TQ-018 (wording only) (documentation-curator) |
| 2026-11-28 | Scope: the Angular frontend is in scope as rung R3 on the owner's instruction "plan the VS-004 frontend slice" (`OD-034`); criteria 10-31 added (R3); Rungs table gets R3 and the real PR links of R1 (#5) and R2 (#9); the Design row for the frontend and the Dependencies paragraph updated; `BQ-010` to `BQ-012`, `TQ-023`, `TQ-024` recorded; "Readiness analysis: VS-004 R3" appended (S1, S2, S4, S5; S2b and S3 pending; R3 is not `Ready`) (requirements-analyst) |
| 2026-11-28 | `BQ-010`, `BQ-011`, `BQ-012`, `TQ-023`, `TQ-024` answered on the owner's in-session delegation; waiver `OD-035` for R3; criteria 13 and 29 now cite the answers instead of working assumptions; the Dependencies paragraph names `OD-035`; R3 Deferred, working assumptions, Alignment, Open questions, S4, S5 and the pickup delta log updated; S2b and S3 stay pending (documentation-curator) |
| 2026-11-28 | S2b UX (R3) written from the `ux-usability-specialist` pass and approved by the owner under the delegation (the approved mockup is not in the repository); `BQ-013` to `BQ-015` recorded and answered; P-1, P-2, P-3 applied to criteria 12, 25, 13; WA-3 refined by `BQ-013`; S5 rows added; S3 stays pending (documentation-curator) |
| 2026-11-28 | "S3 Design (R3)" written (alignment, decisions, simplicity, contract, state model, plan, test list, security notes, risks, probes); Design Frontend row, the R3 Rungs files and the S5 result updated; R3 is `Ready for R3`; no criterion changed, no new BQ or TQ (solution-architect) |
| 2026-11-28 | R3 design review round 1 applied (doc review DR-1 to DR-10, security review SEC-001 to SEC-003; owner delegation): P-4 and P-5 added; criteria 12, 25, 27 and 29, WA-12, UX-7 and the state-matrix "Not applied yet" row amended with dated notes; S3 (R3) updated (pipeline with `defer` and a cancel signal, `incomplete-date` error kind, state model rows, `cache: 'no-store'`, backend hardening steps 8 and 9 under `TQ-025`, test ids `PT-`/`SV-`/`RS-`/`CM-`/`IT-`, new tests CM-31 to CM-36, SV-6, IT-1 to IT-4, coverage per criterion with `OD-036`); Scope, Design, Dependencies, S2 Scope (R3), Impact, Rungs R3, S4 (R3) merge commits, S5 rows and Priority inputs (R3) updated; current result sentence at the head of the R3 readiness analysis (solution-architect) |
| 2026-11-28 | R3 design review round 2 applied (R2-2 to R2-5, step 8 scope; owner delegation): UXA-10 amended (P-4, paging on the shown query); IT-4 dropped and its criterion-21 mapping removed; IT-3 on a container-free factory with `Testing` and `Development` variants; a "SEC-003 / `TQ-026`" coverage row; the JWT setting cited from `TQ-026`, the cache header from `TQ-025`; criterion 29 and the Security notes cite the `BQ-010` residual acceptance; stale alignment and risk sentences replaced, a pickup-delta row appended; step 8 and the Security notes state which responses carry the header (solution-architect) |
| 2026-11-28 | R3 design review round 3 and the pre-push gate (QG-1 to QG-4, RD-1, RD-2, RD-4; owner delegation). Round 3 had added plan step 11 (the manual browser check) and the container-free Development factory in `ApiFactory.cs`. Gate fixes: the inverted JWT line corrected to `jwt.IncludeErrorDetails = env.IsDevelopment();` with `IHostEnvironment` injected into the existing `Configure` (Decision summary, plan step 9); plan step 11 narrowed to the form and the 401 and `failed` states, with the table and paging at 320 px and keyboard paging left to component tests and the `page.route` Playwright rung (`OD-036`), coverage rows 12, 31 and UX-9 updated; focus moves run through `afterNextRender(fn, { injector: this.injector })` (State model); the R3 Deferred "End-to-end journey (Playwright)" row and UX-9 name the `page.route` rung (`OD-036`) and the token source (`TQ-024`); `tests/Api.IntegrationTests/ApiFactory.cs` added to the Rungs R3 row. No criterion changed (solution-architect) |
| 2026-11-28 | Pre-push QG recheck (QG-5, QG-6; owner delegation). QG-5: the Decision summary JWT row and plan step 9 now open with the corrected `jwt.IncludeErrorDetails = env.IsDevelopment();` form. QG-6: with no proxy the Angular dev server answers `/api/orders`, so a browser reaches only the `failed` state; plan step 11 and coverage rows 31 and UX-9 now say so, and the 401 state is covered by CM-17 only. No criterion changed (main session) |
| 2026-11-28 | Local AI review round 1 (owner delegation): UX-7 and CM-31 now keep the not-applied hint hidden until the next submit or Clear filters, matching UXA-5; criterion 13, the S2b Total row and P-3 cite `BC-005` for two fraction digits only (`en-US` grouping is a design choice); the SEC-002 residual now cites the accepted-risk record `OD-037`; `OD-036` narrows its manual check to the `failed` state. No criterion changed in substance (main session) |
| 2026-11-28 | Local AI review round 2 (owner delegation): criterion 29 notes that the accepted residual is `OD-037`. No criterion changed in substance (main session) |
| 2026-11-28 | Local AI review round 3: `OD-037` rows added to the R3 risks table and the S5 decisions table; the R3 Deferred Playwright row calls the mocked rung a browser-level UI check and a deliberate exception to the real-API rule (`OD-036`). No criterion changed (main session) |
| 2026-11-29 | R3 implemented: plan steps 1-9 in commit `4e436c5`, step 10 (docs) in the docs stage: the `frontend/CLAUDE.md` Errors and telemetry row (`OD-037`), the `INDEX.md` row, and two uncovered responses added to step 8 (a 403 from the authorization middleware, `OD-011`; a POST JSON binding-failure 400 outside Development). Reviews: quality-guardian, regression-detective and security found nothing blocking; test gaps QG-1, RD-2 and INFO-2 closed by test-automator: CM-34 amended, CM-37 to CM-39 and PT-3 added, the Create and GetById `Cache-Control` tests mapped to criterion 29. Status and Rung stay in `INDEX.md` (documentation-curator) |
| 2026-11-29 | R3 documentation review (DR-1, DR-2): plan steps 3, 7 and 8 list PT-1 to PT-3, CM-1 to CM-39 and IT-1, IT-2, IT-5, IT-6; the two Cache-Control tests added in the test stage get ids IT-5 and IT-6 (IT-4 stays retired). Local AI review round 2: coverage row 29 cites IT-5 and IT-6 by id, and step 6 lists CM-1 to CM-39. No criterion changed (main session) |
| 2026-11-29 | R3 merged in #20; the Rungs R3 row carries the PR link (main session) |
| 2026-11-29 | Criterion 13 and WA-10 clarified from the VS-001 analysis: "total with no currency" holds only until VS-001 R2 adds the order currency and shows it in the list (`BQ-017`); no behaviour of VS-004 R3 as merged changes (requirements-analyst) |
| 2026-11-30 | CM-6 catalogue row updated with VS-001 R2: the list's total cell shows the currency before the amount (`BQ-017`, VS-001 criterion 32). No VS-004 criterion changed beyond the 2026-11-29 clarification of criterion 13 and WA-10 (code-engineer) |
| 2026-11-30 | Dated notes added for VS-001 R2 on the R3 contract's `OrderResponse` snippet, the `isOrderPage` rule and the RS-9 catalogue row: `currency` is a required string (`BQ-017`). No VS-004 criterion changed (documentation-curator) |
| 2026-11-30 | Dated note added for VS-001 R3 on the contract line "Rate limit: the list endpoint only": `POST /api/orders` now has its own limits, counted separately (`TQ-028`). The list's limits and every VS-004 criterion are unchanged (code-engineer) |
| 2026-12-15 | Dated notes added for VS-001 R4 (in review): `BQ-030` on UXA-5, UX-7 and the S3 (R3) state model (a refresh from the create form clears a filter error; the not-applied hint stays visible, also for an incomplete date); the public `refresh()` noted next to the state model's action table; `DISPLAY_LOCALE` and `TOTAL_FORMAT` now live in `orders-response.ts`, shared by the list and the create form. No criterion changed (documentation-curator) |
| 2026-12-15 | `BQ-030` notes corrected to the built scope after the documentation review of `b20cfa5`: one full statement under the View rules table of "State model (R3)", with the UXA-5 and UX-7 notes pointing to it; `incompleteDateKept`, its effect in `send()` and `refresh()`, the blur recheck `recheckIncompleteDate()` and the "Not-applied hint" row added to the State model. No criterion changed (documentation-curator) |
| 2026-12-15 | Dated note in the Pickup conditions of R1 and of "S4 Dependencies (R3)": VS-001 is `Done` in `INDEX.md` since 2026-12-15 (its close-out). No criterion, status, rung or PR of this slice changes; the `INDEX.md` status of VS-004 stays `In progress` (criteria deferred to a browser rung, `OD-036`) (documentation-curator) |

---

# Readiness analysis: VS-004

Baseline commit: `f1b0adc` (2026-11-19, branch `feat/pipeline-trial-slice`; the readiness analysis was written before the VS-004 records and spec were committed). Analyst: `requirements-analyst`. [Superseded 2026-11-20 for R2: VS-005 is `In progress`, the dependency rule is waived by `OD-008`, and R2 is built stacked on it, see the pickup delta log] Result: `Ready` for R1 (date-range and customer-name filters); R2 (status filter) is `Blocked by VS-005`. Updated 2026-11-19 after the owner answers; the first analysis result was `Blocked by BQ-003, BQ-004, TQ-003`. Steps S1, S2, S3 (requirements-level), S4, S5 done; S2b not applicable. The KB MCP tools were unavailable in this session; the same sources were read from `kb/chunks` and `questions/records` and via `scripts/kb/search.py`.

## S1 Ground

| Question | Finding | Source |
|----------|---------|--------|
| What must the product do? | Orders have five states (draft, placed, paid, shipped, closed; `BC-001` added `cancelled` on 2026-11-20, `OD-013`); one currency per order; amounts have two decimals. No chunk mentions search, filtering, sorting or page size (searches: "order search filter", "list orders page size", "sort order", "text search customer"; `stats`: 39 chunks, none on listing) | `BC-001`, `BC-004`, `BC-005` |
| Prior decisions that apply | Money type and rounding (`OD-001`). No record on search, filters or sorting (qa search "search filter orders"; open records: BQ-001, TQ-001) | `OD-001` |
| Silent or conflicting | Silent: filterable fields, text semantics, sort order, visibility. Conflict: code statuses `open/paid/cancelled` vs `BC-001` states. Gap: no currency column vs `BC-005` | `BQ-003`, `BQ-004`, `BQ-005`, `BQ-006`, `TQ-003`, `TQ-004` |

Landed VS-001 facts (code, not KB): `GET /api/orders?page&pageSize` returns `PagedResponse` sorted by `CreatedAt` desc then `Id`; paging via `OrdersOptions` (default 20, max 100); group `RequireAuthorization()`; order has `CustomerName`, `TotalAmount`, `Status`, `CreatedAt`; index `ix_order_created_at`.

## S2 Scope

See the spec above. Assumptions (safe, flagged): filters combine with AND; additive optional query parameters on the existing route, so no new endpoint and no change when none is given; filtered `totalCount`; invalid filter values give 400 problem details (`src/Api/CLAUDE.md` Errors); no frontend.

## S2b UX

Not applicable (backend only in this trial).

## S3 Design

Simplest viable option: extend `OrdersService.ListAsync` with an optional filter object applied to the `IQueryable` before the count, and bind it from query parameters in the existing endpoint; no new project, layer or interface. Data model delta: none until indexes are justified (a migration would then be needed and reviewed, Immutable Rule 2). API: `GET /api/orders` plus optional parameters for the three filters; 200, 400 (problem details), 401; auth inherited from the group. Risks: the status vocabulary changes under `VS-005`, so R2 must not be built on the old values; a case-insensitive substring match cannot use a plain b-tree index and may need a trigram index on a large table (`OD-003`); text must be escaped so `%` and `_` match literally; visibility (`BQ-006`) may add auth work. Page size and filter limits come from `OrdersOptions`, not literals (Design Principle 3). Rungs: R1 (date range, customer name) and R2 (status filter, after `VS-005`), each service, endpoint and tests; an index, if justified, needs its own reviewed migration. Skills: `backend`, `creating-dtos-and-validation`, `creating-application-services`, `writing-integration-tests`. Deferred: indexes, sorting, amount filter, frontend.

### S3 Design: R1 (solution-architect)

Designed 2026-11-19 against baseline `f1b0adc` plus the uncommitted VS-004 records. Scope: acceptance criteria 1-8; criterion 9 (status filter, R2) is out of scope.

Pipeline: full lane (new query contract on an API) · requirements-analyst done (readiness above) · ux-usability-specialist skip (no UI) · code-engineer -> quality-guardian || regression-detective -> test-automator · security-engineer applies (user input reaches a query; see Security notes) · infrastructure-engineer skip (no resource) · docs: this spec and the `INDEX.md` row in the R1 PR · Alignment Gate: applies (`src/`, `tests/`).

Pickup condition: `docs/slices/CLAUDE.md` says a slice cannot start while a hard dependency is below `Done`, and `VS-001` is `In progress` in `INDEX.md`. The owner granted an exception for R1 on the landed list endpoint (`OD-006`). It does not cover R2; `OD-008` (2026-11-20) grants the same exception for R2 and VS-005. [Note 2026-12-15: `VS-001` is `Done`.]

#### Alignment check (steps 1-5)

| Behaviour | Source | Class |
|-----------|--------|-------|
| Filters are created-date range and customer name (R1); no amount filter | `OD-002` | Confirmed |
| Customer-name match is a case-insensitive substring | `OD-003` | Confirmed |
| Filters combine with AND; `totalCount` counts the filtered set | readiness S2 assumption | KB silent (searches "order search filter", "date range filter time zone"; `stats`: 39 chunks, none on listing) |
| Special characters match literally | criterion 8 | KB silent |
| A calendar date means a UTC day | `OD-005` (`BQ-007`) | Confirmed (was KB silent: search "created date time zone day boundary") |
| Newest first, then `Id` | landed code `OrdersService.ListAsync` | KB silent; decided in `OD-010` (`BQ-005`) |
| Any authenticated caller sees all orders | landed code, group `RequireAuthorization("orders")` | KB silent; decided in `OD-011` (`BQ-006`); the named policy `orders` landed (2026-11-20) |

No Contradicted or Missing item for R1. Chunks read: `BC-001`, `BC-005` (`BC-005` currency is untouched by R1, `TQ-004`). Records recalled: `OD-002`, `OD-003`, `OD-004`, `BQ-005`, `BQ-006`, `TQ-004`. Pass this table to the R1 PR under `Alignment check`.

#### Decision summary

| Decision | Chosen | Rejected and why |
|----------|--------|------------------|
| Where filtering lives | `OrdersService.ListAsync` applies the filter to the `IQueryable` before `CountAsync`; the endpoint parses and validates | A new endpoint or search service: no second consumer; the same route with optional parameters keeps criterion 1 |
| Binding of the new parameters | `string?`, parsed by `OrderListFilter.Parse`, errors returned with `TypedResults.ValidationProblem` | Typed `DateOnly?`: a malformed value gives a bodiless 400 in Production and a 500 in Development, and `11/19/2026` or `2026-11-19T10:00:00` are accepted silently (probe, `TQ-005`). This would fail criterion 5 |
| Date semantics | `yyyy-MM-dd` calendar dates as UTC days (`OD-005`); `created_at >= from 00:00Z` and `created_at < (to + 1 day) 00:00Z`, so both bounds are inclusive (criterion 7) | Full ISO instants (`DateTimeOffset`): the caller picks the zone, but "bounds inclusive" over instants is ambiguous, and `OD-005` fixed UTC days |
| Case-insensitive substring | `EF.Functions.ILike(o.CustomerName, pattern, "\\")` with `pattern = "%" + EscapeLikePattern(term) + "%"`; the SQL is `customer_name ILIKE @pattern ESCAPE '\'` (verified with `ToQueryString()` on Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3) | `CustomerName.ToLower().Contains(term)`: EF escapes the pattern itself (verified), but it folds the column in PostgreSQL (`lower()`) and the term in .NET, which can disagree on non-ASCII letters, and a future trigram index would have to be an expression index |
| Wildcard escaping | Escape `\` first, then `%` and `_`, each prefixed with `\` | Escaping `[`, `]`, `^` as the Npgsql XML doc for `ILike` suggests: those are SQL Server wildcards; PostgreSQL `LIKE`/`ILIKE` has only `%` and `_` |
| Length cap for `customerName` | Reject more than `Order.CustomerNameMaxLength` (200) characters: a longer term cannot match a stored name, and the cap bounds the input | A new Options key: the limit is a fact of the column, not a tunable |
| Index or migration | None. `ix_order_created_at` already serves the date range and the ordering | A `pg_trgm` GIN index for `ILIKE '%x%'`: needs `CREATE EXTENSION` and a reviewed migration; deferred until a measured query shows a need (`tuning-postgresql-queries`); the 1M-row measurement of `OD-030` shows it (name search p95 0.31 to 0.58 s), so it is the open non-blocking `TQ-017`, not yet added |

#### Simplicity statement

| Item | Why |
|------|-----|
| `OrderListFilter` record | Carries the parsed, validated values from the endpoint to the service (one consumer, so the service never parses strings) |
| `Order.CustomerNameMaxLength` constant | The literal `200` already appears twice (`CreateOrderRequest` `StringLength`, `OrderConfiguration` `HasMaxLength`); the filter is the third use. The constant lives on the entity because `Infrastructure` cannot reference `Api`. The model does not change, so no migration |
| New project, layer, interface, Options key, dependency | none |

Deferred: trigram index (measured need, `OD-018`; the need is shown at 1M rows by `OD-030`, open non-blocking `TQ-017`, before the production table passes about 500,000 rows); caller-selectable sort (`BQ-005`, `OD-010`); per-caller visibility (`BQ-006`, `OD-011`); status filter (R2, `VS-005`); problem details for `page`/`pageSize` (`TQ-005`, `OD-016`; done in the follow-up PR); non-ASCII case folding independent of the database locale (`TQ-006`, `OD-017` requires a UTF-8 `LC_CTYPE` instead); frontend.

#### Contract

`GET /api/orders?page&pageSize&createdFrom&createdTo&customerName`. Auth: inherited from the `/api/orders` group, `RequireAuthorization("orders")` (Immutable Rule 7). The named policy `orders` requires an authenticated user and is the seam for staff and customer roles (`OD-011`, `BQ-006`). Rate limit: the list endpoint only, per user, from `RateLimiting` options (`OD-018`, `TQ-007`; chosen default 60 requests per 60 seconds, `OD-018`; at most `RateLimiting:ConcurrentRequestsPerUser` (default 4) requests of one user at the same time, `OD-029`); the partition is the `NameIdentifier` claim, then `sub`, and the identity provider must issue one of them (`OD-026`). [Updated 2026-11-30, VS-001 R3: "the list endpoint only" no longer holds. `POST /api/orders` has its own rate and concurrency limit with the same `RateLimiting` values, counted separately from the list, so the list's limits as described here are unchanged (`TQ-028`).]

| Parameter | Type on the wire | Rule | Absent or empty |
|-----------|------------------|------|-----------------|
| `page`, `pageSize` | string holding an integer | parsed explicitly by `PagingQuery.Parse` (`OD-016`, `TQ-005`): an int in range is accepted, text, decimals, a NUL or a value beyond the int range is a 400 keyed `page` or `pageSize`; a `page` above `Orders:MaxPageNumber` (default 1000, measured in `OD-030`; was 10000 in `OD-025`) is a 400 keyed `page` (`OD-025`, `TQ-015`), which bounds the row offset; zero and negatives are clamped as in VS-001 (`NormalizePaging`, `ComputeSkip`, `OrdersOptions`) | defaults |
| `createdFrom` | string `yyyy-MM-dd` | `DateOnly.TryParseExact(value, OrderListFilter.DateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out _)` | null, empty or whitespace: no lower bound |
| `createdTo` | string `yyyy-MM-dd` | same parse; must not be before `createdFrom` when both are given; `9999-12-31` means no upper bound (avoids the `AddDays(1)` overflow) | null, empty or whitespace: no upper bound |
| `customerName` | string | trimmed; at most `Order.CustomerNameMaxLength` characters after trimming | null, empty or whitespace: no name filter |

Responses:

| Status | When | Body |
|--------|------|------|
| 200 | valid input | `PagedResponse<OrderResponse>` unchanged: `items`, `page`, `pageSize`, `totalCount` (the filtered count) |
| 400 | any filter value invalid | `TypedResults.ValidationProblem(errors)`: `application/problem+json`, `title` "One or more validation errors occurred.", `status` 400, `errors` keyed by parameter name. All errors are reported at once |
| 401 | no credentials | from the group |
| 503 | a database command exceeds `Database:CommandTimeoutSeconds` (default 10) | `application/problem+json`, `status` 503, fixed `title` "Service temporarily unavailable.", fixed `detail`, `type`, `traceId`; header `Retry-After` of `Database:RetryAfterSeconds` (default 5, `OD-029`); no exception text (`OD-025`, `TQ-015`) |
| 429 | the per-user limit is exceeded (`RateLimiting:PermitLimit` per `WindowSeconds`), or more than `RateLimiting:ConcurrentRequestsPerUser` of the user's requests are in flight (`OD-029`; no `Retry-After` then) | `application/problem+json`, `status` 429, fixed `title` "Too many requests.", `type`, `traceId`; header `Retry-After` in seconds (`OD-018`, `TQ-007`) |

Error keys and messages (messages never echo the input):

| Key | Message | Trigger |
|-----|---------|---------|
| `createdFrom` | `createdFrom must be a date in the format yyyy-MM-dd.` | unparseable |
| `createdTo` | `createdTo must be a date in the format yyyy-MM-dd.` | unparseable |
| `createdTo` | `createdTo must not be before createdFrom.` | both valid, `to < from` |
| `customerName` | `customerName must be at most 200 characters.` (the number comes from the constant) | too long |
| `customerName` | `customerName must not contain the NUL character.` | contains U+0000 (PostgreSQL rejects 0x00 in text) |
| `page`, `pageSize` | `page must be a whole number between -2147483648 and 2147483647.` (same for `pageSize`) | not an integer, contains U+0000, or outside the int range |
| `page` | `page must be at most 1000.` (the number is the configured `Orders:MaxPageNumber`, never the input) | `page` above the cap |

The POST `/api/orders` validation uses camelCase keys too (`customerName`, `totalAmount`; `OD-019`, `TQ-008`) and rejects U+0000 in `customerName` with a 400 (`OD-020`, `TQ-009`). A malformed request that the framework reports as a `BadHttpRequestException` (for example invalid JSON) is a 400 problem response in every environment, Development included (`OD-016`). A database command timeout of `Database:CommandTimeoutSeconds` (default 10, lowered from 30 in `OD-025`) applies to every command (`OD-018`); a timeout answers 503 with `Retry-After`, any other exception keeps its status. A migration run sets its own larger value.

Ordering: unchanged, `CreatedAt` descending, then `Id` ascending (`BQ-005` working assumption). Filters combine with AND.

#### Implementation plan for code-engineer

| Order | Task | File | Skill | Depends on | Test |
|-------|------|------|-------|------------|------|
| 1 | Add `public const int CustomerNameMaxLength = 200;` to `Order`; use it in `HasMaxLength(Order.CustomerNameMaxLength)` | `src/Infrastructure/Persistence/Entities/Order.cs`, `src/Infrastructure/Persistence/Configurations/OrderConfiguration.cs` | `database` | - | `dotnet ef migrations has-pending-model-changes --project src/Infrastructure --startup-project src/Api` reports no changes |
| 2 | `CreateOrderRequest`: `StringLength(Order.CustomerNameMaxLength, MinimumLength = 1)`. Add `OrderListFilter` (below) | `src/Api/Features/Orders/Dtos.cs` | `creating-dtos-and-validation` | 1 | existing `Create_CustomerNameOf201Characters_ReturnsValidationProblem` stays green; unit tests U1-U5 |
| 3 | `ListAsync(int? page, int? pageSize, OrderListFilter filter, CancellationToken ct)`; add `ApplyFilter` and `EscapeLikePattern` (below); apply before `CountAsync` | `src/Api/Features/Orders/OrdersService.cs` | `creating-application-services` | 2 | U6; integration I1-I9 |
| 4 | List handler takes `string? createdFrom, string? createdTo, string? customerName`, calls `OrderListFilter.Parse`, returns `TypedResults.ValidationProblem(errors)` on errors, else `TypedResults.Ok(await service.ListAsync(page, pageSize, filter, ct))` | `src/Api/Features/Orders/OrdersEndpoints.cs` | `backend` | 3 | I5, I6 |
| 5 | Unit tests | `tests/Api.UnitTests/OrderListFilterTests.cs` (new) | `creating-xunit-tests` | 2, 3 | U1-U6 |
| 6 | Integration tests | `tests/Api.IntegrationTests/OrdersSearchTests.cs` (new, own `IClassFixture<ApiFactory>`) | `writing-integration-tests` | 4 | I1-I9 |
| 7 | `INDEX.md` row (status, rung) and this file's revision log | `docs/slices/INDEX.md`, this file | `updating-internal-docs` | 6 | - |

Shapes (names are binding; bodies are the code-engineer's):

```csharp
// Dtos.cs
public sealed record OrderListFilter(DateOnly? CreatedFrom, DateOnly? CreatedTo, string? CustomerName)
{
    public const string DateFormat = "yyyy-MM-dd";
    public static readonly OrderListFilter None = new(null, null, null);

    /// Parses raw query values; Errors is empty when Filter is usable. Messages never echo input.
    internal static (OrderListFilter Filter, Dictionary<string, string[]> Errors) Parse(
        string? createdFrom, string? createdTo, string? customerName);
}

// OrdersService.cs
private const string LikeEscapeCharacter = "\\";   // PostgreSQL LIKE escape; protocol constant, not a tunable
internal static string EscapeLikePattern(string term);      // "\" -> "\\", then "%" -> "\%", "_" -> "\_"
internal static IQueryable<Order> ApplyFilter(IQueryable<Order> query, OrderListFilter filter);
```

`ApplyFilter` rules:
- Compute the bounds into locals before the lambdas: `new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero)`. Keep the offset zero (UTC), as `CreatedAt` is stamped; the SQL probe used only zero offsets, so a non-zero offset is unverified with Npgsql.
- Skip the upper bound when `CreatedTo == DateOnly.MaxValue`.
- Build `pattern` into a local, so EF sends it as a parameter.
- No logging of filter values (see Security notes).

#### Test list (for code-engineer, test-automator and the reviewers)

Unit (`tests/Api.UnitTests/OrderListFilterTests.cs`, no database):

| Id | Test | Criterion |
|----|------|-----------|
| U1 | `Parse_AllAbsent_ReturnsNoneWithoutErrors` (null, `""`, `"  "` for each parameter) | 1 |
| U2 | `Parse_ValidDates_ReturnsDates`, including `from == to` | 7 |
| U3 | `Parse_MalformedDate_ReturnsErrorKeyedByParameter`: theory over `2026-13-40`, `19/11/2026`, `11/19/2026`, `2026-11-19T10:00:00`, `2026-1-5`, `abc`, for each of `createdFrom` and `createdTo` | 5 |
| U4 | `Parse_FromAfterTo_ReturnsCreatedToError`; `Parse_MalformedFromAndTooLongName_ReturnsBothErrors` | 5 |
| U5 | Split in the code into `Parse_CustomerNameAtLimit_IsAccepted`, `Parse_CustomerNameOverLimit_ReturnsCustomerNameError`, `Parse_CustomerNamePaddedOverLimit_IsTrimmedBeforeTheCheck`, `Parse_CustomerNameWithNul_ReturnsCustomerNameErrorWithoutEchoingInput` and `Parse_CustomerNameWithSpaces_IsTrimmed`: 200 characters accepted, 201 rejected (key `customerName`), NUL rejected, `"  acme  "` gives `"acme"` | 5, 8 |
| U6 | `EscapeLikePattern_SpecialCharacters_AreEscaped`: `50%` -> `50\%`, `a_b` -> `a\_b`, `a\b` -> `a\\b`, `\%` -> `\\\%`, `Acme` unchanged | 8 |

Integration (`tests/Api.IntegrationTests/OrdersSearchTests.cs`, real PostgreSQL).

Isolation rules:
- Seed rows through `AppDbContext` from `factory.Services.CreateScope()` with an explicit `CreatedAt`; the POST endpoint stamps the system clock.
- Each test uses a unique name token (for example `$"zq{Guid.NewGuid():N}"`) and, for tests without a name filter, its own far-past year that no other test uses.
- Use whole-microsecond times. PostgreSQL rounds to microseconds, so `23:59:59.9999999` would become the next day.
- Every 400 test asserts the status, the content type `application/problem+json`, and the `errors` key.

| Id | Test | Criterion |
|----|------|-----------|
| I1 | `List_NoFilter_ReturnsSameAsUnfilteredOrderAndTotal`: newest first, then `Id`, `totalCount` equals all rows | 1 |
| I2 | `List_FilterMatchesNothing_ReturnsEmptyItemsAndZeroTotal` | 2 |
| I3 | `List_DateRangeAndName_ReturnsOnlyOrdersMatchingBoth`: seed in-range/out-of-range by name and by date | 3 |
| I4 | `List_FilteredSecondPage_TotalCountIsFilteredSet` (seed 3 matches plus non-matches, `pageSize=2&page=2`: 1 item, `totalCount` 3); `List_FilteredHugePageSize_IsClampedToMaxPageSize` | 4 |
| I5 | `List_InvalidFilter_ReturnsValidationProblem`: theory over `createdFrom=2026-13-40`, `createdFrom=11/19/2026`, `createdTo=abc`, `createdFrom=2026-11-20&createdTo=2026-11-19`, `customerName=<201 x>`, `customerName=%00`, `customerName=ac%00me`, asserting the key for each | 5 |
| I6 | `List_FilterWithoutCredentials_ReturnsUnauthorized` (`AnonymousHeader` with `customerName=x`) | 6 |
| I7 | `List_DateRange_BoundsAreInclusiveUtcDays`: rows at `from 00:00:00Z` and `to 23:59:59.999999Z` are in; `from-1 23:59:59.999999Z` and `to+1 00:00:00Z` are out; plus from-only and to-only cases; `createdTo=9999-12-31` returns 200 | 7 |
| I8 | `List_CustomerName_MatchesCaseInsensitiveSubstring`: `"<token> ACME Widgets"` found by `acme`, `WIDG`, `me wi`, `<token>`; one accented case (`ÉCOLE` found by `école`) documents the container locale (`TQ-006`) | 8 |
| I9 | `List_CustomerName_WildcardsMatchLiterally`: names `"<token> 50% off"`, `"<token> 500 off"`, `"<token> a_b"`, `"<token> axb"`, `"<token> back\slash"`, `"<token> backslash"`. Searching `50%` finds only the first, `a_b` only `a_b`, `k\s` only `back\slash`, and `%` alone (with the token) does not match everything | 8 |

#### Security notes (security-engineer: applies)

The trigger is an API contract change in which caller input reaches a database query (`_SHARED-PATTERNS.md` "run proactively on auth, data, API ... changes"; `security-engineer` review area "Input and API"). The review covers the R1 diff alongside the review pair.

| Topic | Design position | For the reviewer to confirm |
|-------|-----------------|-----------------------------|
| Injection | Every value reaches SQL as a parameter (`@pattern`, bounds); the escape character is a constant | No string concatenation into SQL; `ToQueryString()` shows parameters |
| Pattern amplification | Caller wildcards are escaped, so the pattern is always `%literal%`; length is capped at 200 | Escape order (`\` first) and tests I9, U6 |
| Error content | Messages are fixed text, never echo input; no exception text | I5 bodies |
| Personal data | A customer name may identify a person. It travels in the query string, so it can land in access logs, proxy logs and OpenTelemetry `url.query`. The design does not log the term. Moving to POST is not proposed | Classification call: is a customer name personal data here; is query-string redaction needed in observability (adopter's backend, not yet configured) |
| Visibility | Any authenticated caller can search all orders, which makes name enumeration easier than paging. Decided in `OD-011`; the named policy `orders` is the seam for roles | Revisit as Critical before customers can obtain tokens |
| Rate limiting | Per-user fixed window and a command timeout, from validated options (`OD-018`); the partition claim is decided in `OD-026`, the cost bounds in `OD-025` (page cap, timeout default 10 s, 503) | Limits from options, 429 problem response, per-user partition |

#### Risks and questions

| Id | Type | Decider | Blocks R1? | Topic |
|----|------|---------|------------|-------|
| `TQ-005` | TQ | tech-lead | no | Problem details for malformed typed query parameters (VS-001 `page`/`pageSize` gap) |
| `TQ-006` | TQ | tech-lead | no | Non-ASCII case-insensitivity depends on the database `LC_CTYPE` |
| `BQ-007` | BQ | product-owner | no | Time zone of a calendar day for the created-date filter: answered, UTC days (`OD-005`) |
| `BQ-005`, `BQ-006` | BQ | product-owner | no | answered 2026-11-20 (`OD-010`, `OD-011`) |
| `TQ-013`, `TQ-014`, `TQ-015` | TQ | tech-lead | no | raised 2026-11-20 by the follow-up PR review, answered the same day: rate-limit partition claim (`OD-026`), where log redaction is enforced (`OD-027`), query cost bounds (`OD-025`) |

## S4 Dependencies

| Depends on | Type (hard/soft) | Status | Conflict with open PR? |
|------------|------------------|--------|------------------------|
| VS-005 | hard, R2 only | `In progress` (2026-11-20; R2 stacked on it, see the delta log) | none known |
| VS-001 | hard | In progress (INDEX); list endpoint present in code; pickup exception for R1 by `OD-006`, for R2 by `OD-008` | none known; no open PR branches besides `chore/frontend-lockfile`, `docs/local-review-is-the-gate`, `docs/verify-model-prices` (not inspected for overlap: touch docs/frontend only by name) |

## S5 Decisions and blockers

| Record | Type | Decider | Blocks which rung | Resolved? |
|--------|------|---------|-------------------|-----------|
| BQ-003 | BQ | product-owner | R1, R2 (filter set) | yes, `OD-002` |
| BQ-004 | BQ | product-owner | R1 (text search) | yes, `OD-003` |
| TQ-003 | TQ | tech-lead | R2 (status filter) | yes, `OD-004`; delivery tracked as `VS-005` |
| BQ-005 | BQ | product-owner | none (assume newest first) | yes, `OD-010` (2026-11-20) |
| BQ-006 | BQ | product-owner | none (assume VS-001 visibility, flag to security-engineer) | yes, `OD-011` (2026-11-20); implemented (named policy `orders`) |
| TQ-004 | TQ | tech-lead | none (amount filter excluded by `OD-002`) | yes, `OD-015` (2026-11-20) |
| TQ-005 | TQ | tech-lead | none (R1 binds its new parameters as strings) | yes, `OD-016` (2026-11-20); implemented (`page`, `pageSize` string-parsed, `BadHttpRequestException` is a 400) |
| TQ-006 | TQ | tech-lead | none (ASCII folding is locale-independent; R1 tests the container locale) | yes, `OD-017` (2026-11-20) |
| BQ-007 | BQ | product-owner | R1 (date semantics, was a working assumption) | yes, `OD-005` |
| TQ-007 | TQ | tech-lead | none (open, non-blocking, not accepted: SEC-001, no rate limit or query timeout) | yes, `OD-018` (2026-11-20); implemented (per-user rate limiter, command timeout; trigram index not added) |
| BQ-008 | BQ | product-owner | none (open, non-blocking, not accepted: SEC-002, customer name in URL query strings) | yes, `OD-012` (2026-11-20) |
| TQ-008 | TQ | tech-lead | none (ValidationProblem key casing differs GET vs POST, RD-1) | yes, `OD-019` (2026-11-20); implemented (camelCase keys, case-sensitive POST test) |
| TQ-009 | TQ | tech-lead | none (NUL in create customer name, pre-existing in VS-001, SEC-003 adjacent) | yes, `OD-020` (2026-11-20); implemented (create rejects U+0000 with a 400) |
| TQ-011 | TQ | tech-lead | none (status filter input rules, criterion 9) | yes, `OD-021` (2026-11-20) |
| TQ-013 | TQ | tech-lead | none (rate-limit partition claim) | yes, `OD-026` (2026-11-20); implemented as a documented requirement (`src/Api/CLAUDE.md`) |
| TQ-014 | TQ | tech-lead | none (where log redaction is enforced) | yes, `OD-027` (2026-11-20); a required infrastructure checklist item, deployment follow-up until a target is chosen |
| TQ-016 | TQ | tech-lead | none (pool size, load test at the largest page and table) | yes, `OD-030` (2026-11-20); implemented (`Database:MaxPoolSize` default 20, `Orders:MaxPageNumber` default lowered to 1000; trigram index threshold reached, `TQ-017` open and non-blocking, index not added) |
| TQ-017 | TQ | tech-lead | none (open, non-blocking: trigram index and minimum `customerName` term length, trigger about 500,000 rows or p95 above 300 ms, evidence in `OD-030`) | no |
| TQ-015 | TQ | tech-lead | none (query cost bounds) | yes, `OD-025` (2026-11-20); implemented (page cap, timeout default 10 s, 503 on a timeout) |
| OD-006 | OD | product-owner | R1 pickup (hard dependency VS-001 not `Done`) | yes, exception for R1 only |
| OD-008 | OD | product-owner | R2 pickup (hard dependency VS-001 not `Done`) | yes, exception for R2 and VS-005 only |

BQ-006 note (security-engineer review): severity is Low under the working assumption and becomes Critical if answered 'restricted'. Answered 2026-11-20 in `OD-011` (all orders visible to any authenticated caller, a named authorization policy now, revisit as Critical before customers can obtain tokens); the named policy `orders` is implemented. [Updated 2026-11-20: implemented in the follow-up PR]

[Updated 2026-11-20: the policy, rate limit and command timeout are implemented in the follow-up PR.] Both Medium findings are now decided, not accepted as risks: SEC-001 (`TQ-007`, no rate limit or query timeout; measured about 0.4-1.6 s per search at 1M rows) in `OD-018` (rate limiter and command timeout, implemented; the remaining query-cost questions were answered in `OD-025`), and SEC-002 (`BQ-008`, customer name in URL query strings and so in logs) in `OD-012` (personal data, GET kept, redaction requirements; the redaction configuration is deployment work, where it is enforced is `TQ-014`). Until that configuration exists the SEC-002 exposure described in the finding remains; where it is enforced is decided in `OD-027` (a required infrastructure checklist item). The cost bounds of `TQ-015` are decided in `OD-025` and implemented (page cap, 10 s default timeout, 503 on a timeout). The R1 PR may cite this paragraph.

Blockers (rows that block a rung) are all resolved for R1. The nine rows (BQ-005, BQ-006, TQ-004, TQ-005, TQ-006, TQ-007, BQ-008, TQ-008, TQ-009) were non-blocking and are all answered (see the Resolved column). R2 additionally waits for `VS-005` to be `Done`. [Superseded 2026-11-20: R2 is built stacked on VS-005 (`In progress`), the dependency rule is waived by `OD-008`, and R2 cannot merge before VS-005; see the pickup delta log.]

## Priority inputs

Value 3 (finding orders is useful, not core), Urgency 2 (no deadline), Unblocks 0 (no slice waits), Effort 2 (one rung, small). Priority (2*3 + 2*2 + 0) / 2 = 5.00.

## Pickup delta log

| Date | Compared with | Result (unchanged / deltas) |
|------|---------------|-----------------------------|
| 2026-11-19 | baseline `f1b0adc` (analysis written against it) | n/a, first analysis |
| 2026-11-19 | `HEAD` `f1b0adc` (R1 design) | unchanged: no commit since the baseline; the working tree differs only by the uncommitted VS-004 docs and records |
| 2026-11-19 | `OD-006` (pickup exception for R1); `HEAD` `f1b0adc` unchanged since the baseline | unchanged. The hard dependency VS-001 is `In progress` in the INDEX: R1 may start by `OD-006`, R2 may not (waits for VS-005) [superseded 2026-11-20, see the next row] |
| 2026-11-20 | `main` `2a74f27` (R2 pickup) | VS-005 is `In progress` on the same branch, not `Done`, and `OD-006` covers R1 only; `OD-008` (2026-11-20) waives the dependency rule for R2 and VS-005. R2 is built stacked on VS-005 and cannot merge before it. `BC-001`, `OD-002`, `OD-004` re-read: unchanged |

---

# Readiness analysis: VS-004 R3 (Angular frontend)

Result (current, 2026-11-28): `Ready for R3`. S1-S5 are done, no readiness blocker is open (`TQ-017` is open and non-blocking), and the pickup waiver is `OD-035`. The paragraph below is the history of this result.

Baseline commit: `7aec2f70bddce3a8c877a9de08dfe253a768b8cb` (2026-11-28, branch `docs/vs-004-r3-frontend-plan`, the same commit as `main`; read from the `.git` ref files because the analyst has no shell). Analyst: `requirements-analyst`. Result: S1, S2, S4 and S5 done; S2b (UX) and S3 (design) pending, so R3 is not `Ready` yet. `BQ-011` (no waiver of the hard dependency VS-001 for R3) is a pickup gate, not a readiness blocker under `OD-022`: R3 can become `Ready for R3` after S2b and S3, but its first code PR cannot start until `BQ-011` is answered. The scope is `OD-034`. [Updated 2026-11-28: `BQ-010`, `BQ-011`, `BQ-012`, `TQ-023` and `TQ-024` are answered (see S5 and the pickup delta log); the waiver is `OD-035`; S2b and S3 are still pending, so R3 is still not `Ready for R3`] [Updated 2026-11-28: S2b is done and approved (`BQ-013`, `BQ-014` and `BQ-015` answered); only S3 is pending] [Updated 2026-11-28: S3 is done ("S3 Design (R3)"); S1-S5 are done and R3 is `Ready for R3`] The `business-kb` and `qa-kb` MCP tools were available and used. R1 and R2 above are unchanged.

## S1 Ground (R3)

| Question | Finding | Source |
|----------|---------|--------|
| What must the product do? | Orders have six states, five built in code (`draft`, `placed`, `paid`, `shipped`, `closed`; `cancelled` arrives with a cancellation feature); one currency per order, two decimals, and the order has no currency column. No chunk describes a screen, a search form, paging, a date display or an error message (`stats`: 39 chunks, the `orders` topic holds `BC-001`, `BC-004`, `BC-005`; the rest are framework chunks `QF-*`). Searches: "order list screen search filter user interface", "date display time zone user interface", "pagination results per page sign in session expired", "staff customers who uses the order screen": only `BC-001`, `BC-004`, `BC-005` | `BC-001`, `BC-005` |
| Prior decisions that apply | Filters: status, created-date range, customer name, no amount (`OD-002`, `OD-015`); name is a case-insensitive substring (`OD-003`); dates are UTC days (`OD-005`); newest first, no caller sort (`OD-010`); status input rules (`OD-021`, `TQ-011`); six states and `cancelled` not filterable yet (`OD-013`, `BQ-009`); any authenticated caller sees all orders (`OD-011`); customer name is personal data, GET kept "for R1 only" (`OD-012`, `BQ-008`); explicit parsing of `page` and `pageSize`, malformed input is a 400 problem (`OD-016`); camelCase error keys (`OD-019`); rate limit, concurrency limit, timeout, page cap, 503 with `Retry-After` (`OD-018`, `OD-025`, `OD-029`, `OD-030`); slice and record process rules (`OD-022`); the R3 scope (`OD-034`). Searches in `qa-kb`: "frontend order list search filters UI", "states loading error empty data orders list", "customer name in URL query string personal data", "Angular frontend scope out of scope". A text search of `questions/records` for frontend, Angular, screen, UI and browser finds only `OD-032` (build scripts, unrelated). Open before this analysis: `TQ-017` only | `OD-002`, `OD-003`, `OD-005`, `OD-010`, `OD-011`, `OD-012`, `OD-013`, `OD-015`, `OD-016`, `OD-018`, `OD-019`, `OD-021`, `OD-022`, `OD-025`, `OD-029`, `OD-030`, `OD-034` |
| States of a data view | The rule (loading, error, empty and data states, explicit) comes from `frontend/CLAUDE.md` and the `frontend` skill; the current component implements them (`frontend/src/app/features/orders/orders.component.ts`). No record words them | `frontend/CLAUDE.md` (not a KB record) |
| Silent or conflicting | KB silent on: when a search runs, URL state, date display and zone on screen, page size on screen, wording of errors, sign-in. Conflict: `OD-012` keeps GET "for R1 only" and requires a later question when the search is extended; the browser screen is that extension (`BQ-010`). Missing: a waiver of the hard dependency for R3 (`BQ-011`). Stale: the spec said "Out: frontend" (updated by `OD-034`); the INDEX rows of VS-004 and VS-005 showed no rung and no PR (corrected 2026-11-28) | `BQ-010`, `BQ-011`, `BQ-012`, `TQ-023`, `TQ-024`; the rest are working assumptions below |

### Backend contract facts for R3 (code on `main`, baseline `7aec2f7`)

| Topic | Fact | File |
|-------|------|------|
| Route and auth | `GET /api/orders`; group `RequireAuthorization("orders")` (policy `RequireAuthenticatedUser` only, so no 403 today); rate-limit policy `orders-list` | `src/Api/Features/Orders/OrdersEndpoints.cs`, `OrdersAuthorization.cs`, `OrdersRateLimit.cs` |
| Query parameters | All optional strings: `page`, `pageSize`, `createdFrom`, `createdTo`, `customerName`, `status` | `OrdersEndpoints.cs` |
| 200 body | `PagedResponse`: `items` (`id` Guid, `customerName`, `totalAmount` decimal, `status`, `createdAt` instant), `page`, `pageSize`, `totalCount` (the filtered count); the response echoes the normalized `page` and `pageSize` | `src/Api/Features/Orders/Dtos.cs`, `OrdersService.cs` |
| Order | `createdAt` descending, then `id` ascending; no sort parameter | `OrdersService.ListAsync` |
| Paging limits | Default page size 20 (`Orders:DefaultPageSize`), cap 100 (`Orders:MaxPageSize`, larger values clamp); `page` below 1 clamps to 1; `page` above `Orders:MaxPageNumber` (1000) is a 400 keyed `page`; a non-integer or out-of-range value is a 400 keyed `page` or `pageSize` | `src/Api/Options/OrdersOptions.cs`, `src/Api/appsettings.json`, `PagingQuery` in `Dtos.cs` |
| Date filters | `createdFrom`, `createdTo` exactly `yyyy-MM-dd`; UTC days, both bounds inclusive; `9999-12-31` means no upper bound; blank means none | `OrderListFilter` in `Dtos.cs`, `OrdersService.ApplyFilter` |
| Name filter | Trimmed, at most 200 characters (`Order.CustomerNameMaxLength`), no NUL; blank means none; case-insensitive substring, `%` and `_` literal | `Dtos.cs`, `src/Infrastructure/Persistence/Entities/Order.cs` |
| Status filter | One exact lowercase value of `draft`, `placed`, `paid`, `shipped`, `closed` (`OrderStatuses.All`), trimmed; blank means none | `Order.cs`, `Dtos.cs` |
| 400 | `application/problem+json`, `title` "One or more validation errors occurred.", `errors` keyed by camelCase parameter name (`createdFrom`, `createdTo`, `customerName`, `status`, `page`, `pageSize`), each a list of messages; all errors in one response; messages never echo the input. A malformed request that the framework rejects (for example invalid JSON) is also a 400 problem | `Dtos.cs`, `OrdersEndpoints.cs`, `Program.cs` |
| 400 messages | `createdFrom must be a date in the format yyyy-MM-dd.`; `createdTo must be a date in the format yyyy-MM-dd.`; `createdTo must not be before createdFrom.`; `customerName must be at most 200 characters.`; `customerName must not contain the NUL character.`; `status must be one of: draft, placed, paid, shipped, closed.`; `page must be a whole number between -2147483648 and 2147483647.` (same for `pageSize`); `page must be at most 1000.` | `Dtos.cs` |
| 429 | Per user (claim `NameIdentifier`, then `sub`): `RateLimiting:PermitLimit` 60 per `WindowSeconds` 60, and `ConcurrentRequestsPerUser` 4 at the same time. `application/problem+json`, `status` 429, `title` "Too many requests.". `Retry-After` (seconds) is set when the limiter provides one; the concurrency rejection has none | `OrdersRateLimit.cs`, `src/Api/Options/RateLimitingOptions.cs` |
| 503 | A database command over `Database:CommandTimeoutSeconds` (10) or a pool wait over `ConnectionWaitTimeoutSeconds` (5): `application/problem+json`, `status` 503, `title` "Service temporarily unavailable.", fixed `detail`, `Retry-After` of `Database:RetryAfterSeconds` (5) | `src/Api/Common/DatabaseTimeoutProblem.cs`, `src/Api/Options/DatabaseOptions.cs` |
| 401 | From the JWT bearer authentication of the group. The body shape is not verified (probe below): the screen must not depend on a body | `Program.cs` |
| Cost | A name search runs two scans, p95 0.31 to 0.58 s at 1M rows on one machine; `TQ-017` (open) may add a minimum term length of 3 as a 400 | `OD-030`, `TQ-017` |
| Reachability | No `UseCors` and no static-file hosting in `src/`; no dev proxy in `frontend/angular.json` | `src/Api/Program.cs`, `frontend/angular.json` |

### Existing frontend facts for R3

| Topic | Fact | File |
|-------|------|------|
| Component | `OrdersComponent`, standalone, OnPush, signals `orders` and `state` (`loading`, `error`, `empty`, `data`); one `list()` call in `ngOnInit`; table of customer, total, status; no form, no paging control, no created column; any error gives `Orders could not be loaded.`, empty gives `No orders yet.` | `frontend/src/app/features/orders/orders.component.ts` |
| API client | `OrdersApiService.list(page = 1, pageSize = 20)` sends `page` and `pageSize` and reads `API_BASE_URL`; the literal 20 breaks Design Principle 3 and goes in R3 | `frontend/src/app/features/orders/orders-api.service.ts` |
| Models | `OrderResponse`, `PagedResponse<T>`; "Mirrors `Dtos.cs`; change both in the same PR"; no filter or problem-details type yet | `frontend/src/app/features/orders/models.ts` |
| Tests | Three Vitest tests (empty text, a row, error text) with `HttpTestingController`; they stay green or change with the criteria | `frontend/src/app/features/orders/orders.component.spec.ts` |
| Host | `App` renders `<app-orders />` directly; `app.config.ts` provides `HttpClient` and the auth interceptor only (no router) | `frontend/src/app/app.ts`, `app.config.ts` |
| Auth | The interceptor adds the bearer token only if `AUTH_TOKEN` returns one; the default returns `null`, so every call is a 401 until wired (`TQ-024`) | `frontend/src/app/core/auth.interceptor.ts`, `frontend/CLAUDE.md` |

## S2 Scope (R3)

In: the criteria 10-31 of the table above (R3). The screen filters, pages and shows the four states and each backend error of the list endpoint; the backend contract is used as it is, with no backend change. [Updated 2026-11-28, R3 security review: two backend hardening items are in R3, `Cache-Control: no-store` on the `/api/orders` group and no JWT error details outside Development (`TQ-025`, answered); the request and response contract is otherwise unchanged] [Updated 2026-11-28, review round 2: the JWT item is `TQ-026`]

Out: amount filter (`OD-002`, `OD-015`), selectable sort (`OD-010`), visibility changes (`OD-011`), `cancelled` choice (`OD-013`), any backend change other than the `TQ-025` cache header and the `TQ-026` JWT setting (wording updated 2026-11-28, review round 2).

### R3 Deferred

| Item | Why deferred | Revisit when |
|------|--------------|--------------|
| End-to-end journey (Playwright) | needs an authenticated state, which needs the token source (`TQ-024`, answered: no sign-in flow in R3). [Updated 2026-11-28, RD-2: a Playwright rung with `page.route` mocks (`OD-036`); the authenticated journey waits for the token source (`TQ-024`)] [Updated 2026-11-28, local AI review round 3: the mocked rung is a browser-level UI check, not the end-to-end journey; it is a deliberate exception to the real-API rule of `frontend/CLAUDE.md` and the `writing-playwright-e2e-tests` skill, under `OD-036`, and it does not count as journey coverage. The authenticated journey runs against a real API] | the token source exists (its own slice or task); the mocked rung does not wait for it (`OD-036`) |
| URL and state persistence (deep links, back button, refresh) | no record supports it; `OD-012` cuts against a customer name in a page URL; `BQ-010` (answered) keeps the name out of the URL and storage; no router in the app | the owner asks |
| Page-size choice, deep paging | server default is enough; the page cap is a recorded limit (`OD-030`) | a recorded user need |
| Sign-in flow | provider not chosen (`TQ-024`, answered: R3 has none) | an identity provider is chosen |
| As-you-type search | cost and limits (`OD-018`, `OD-029`, `OD-030`) | `TQ-017` decided and measured |
| Same-origin proxy or CORS | `TQ-023` (answered: end state same origin; R3 builds without a proxy or CORS) | the deployment target is chosen |

### Working assumptions (safe, reversible; each can become a BQ if the owner objects)

| Id | Assumption | Basis |
|----|-----------|-------|
| WA-1 | The search runs on submit (button or Enter), not as you type | each search costs two scans, 60 requests per 60 seconds and 4 at once per user (`OD-018`, `OD-029`), p95 0.31 to 0.58 s at 1M rows (`OD-030`); typing would reach the 429 quickly; `TQ-017` may add a minimum term length |
| WA-2 | Filters and page are not reflected in the page URL and not stored; no router is added; a reload starts unfiltered | no record supports persistence; `OD-012`; `app.config.ts` has no router (criterion 29). The customer name part is decided: `BQ-010` (answered), the name is held in memory only |
| WA-3 | Date inputs are native `type="date"` controls, whose value is already `yyyy-MM-dd`, the wire format (`OD-005`); format and date-order validation stay on the server. Refined 2026-11-28 by `BQ-013` (answered, option 1): the screen stops the search when the browser flags an incomplete date (`validity.badInput`) and shows `Enter a full date, or clear the field.`; this is the one client rule beyond WA-3 | server messages are authoritative (criterion 17); no format literal in the client |
| WA-4 | The status control is a choice of "all" plus the five wire values, held as one constant of the feature that mirrors `OrderStatuses.All` and is checked by a parity test | `OD-021`, `OD-013`; `frontend/CLAUDE.md` Contract check; coupling category C1 of `verifying-cross-file-coupling`; a statuses endpoint would have one consumer |
| WA-5 | The screen sends no `pageSize` and shows the page size of the response; there is no page-size choice; the page cap is never hard-coded | `Orders:DefaultPageSize` is server configuration; Design Principle 3; `OD-030` |
| WA-6 | No length or minimum-length rule in the client; the server's 400 message is shown next to the field | `Order.CustomerNameMaxLength` lives in the backend; `TQ-017` may change the minimum |
| WA-7 | Errors 429 and 503 are not retried automatically; the user chooses to try again; `Retry-After` is displayed only | an automatic retry adds load on a saturated server (`OD-029`, `OD-030`) |
| WA-8 | A 401 is its own error state and R3 has no sign-in flow (decided, no longer an assumption) | `TQ-024` (answered, option 1) |
| WA-9 | The newest request wins: an older answer is ignored | avoids showing results for filters that are no longer applied |
| WA-10 | The total is shown as a number as today, with no currency. [Clarified 2026-11-29: holds until VS-001 rung R2 merges, which adds the currency and shows it in the list (`BQ-017`, VS-001 criterion 32)] | the order has no currency column (`OD-015`, `BC-005`) |
| WA-11 | The screen adds a created column (no record requires one; the current table has none) so that the date filters can be checked by eye; the time is shown in UTC and labelled (decided: `BQ-012` answered, option 1; the created column itself stays a design choice, no record requires it) | `BQ-012` (answered, option 1) |
| WA-12 | Paging and try-again use the applied filters, not edits typed but not submitted. [Clarified 2026-11-28, R3 design review DR-2: paging uses the query of the page currently shown; Try again re-sends the request that failed; a page request sent while a submit is loading supersedes the submit] | criteria 24, 25 |
| WA-13 | A rejected filter shows no results as if it were applied; a rejected page keeps the rows already shown | criteria 17, 18 |

### Alignment check (steps 1-5, R3)

Scope: criteria 10-31. Chunks re-fetched: `BC-001`, `BC-005`. Records recalled: see S1. The step 6 record travels to the R3 PR under `Alignment check`.

| Class | Items |
|-------|-------|
| Confirmed | filters are status, date range, customer name, no amount (`OD-002`, `OD-015`); name is a case-insensitive substring (`OD-003`); UTC days (`OD-005`); newest first, no caller sort (`OD-010`); status values and input rules (`BC-001`, `OD-021`, `OD-013`); problem-details errors, camelCase keys, page cap, 429, 503 with `Retry-After` (`OD-016`, `OD-019`, `OD-018`, `OD-025`, `OD-029`, `OD-030`); any authenticated caller sees all orders (`OD-011`); no currency shown (`OD-015`, `BC-005`) |
| Contradicted | none by a record. The spec line "Out: frontend" is superseded by the owner decision `OD-034` (spec updated) |
| Missing | none now: the decision that `OD-012` requires for a search extended beyond R1 is `BQ-010` (answered 2026-11-28); the waiver for the R3 pickup is `OD-035` (`BQ-011` answered 2026-11-28) |
| KB silent (unverified in KB) | screen layout and wording; search on submit (WA-1); no URL state (WA-2); no page-size choice (WA-5); created column and time zone shown (`BQ-012`); error wording; sign-in (`TQ-024`); browser reachability (`TQ-023`) |

### Impact (R3)

| Layer | Change | Skill |
|-------|--------|-------|
| Database | none | none |
| API contract | none; the contract is consumed as built (a CORS or proxy change only if `TQ-023` option 2). [Updated 2026-11-28: plus a `Cache-Control: no-store` response header on the `/api/orders` group (`TQ-025`) and no JWT error details outside Development (`TQ-026`, review round 2)] | `backend` (added 2026-11-28) |
| Angular client | `models.ts`: list query, problem-details type, status constant; `orders-api.service.ts`: filter parameters, drop the page-size literal, read `Retry-After` from error responses | `creating-angular-api-clients`, `verifying-cross-file-coupling` |
| Angular screen | `orders.component.ts`: filter form, applied versus typed filters, paging, states and error variants | `frontend`, `managing-state-with-signals`, `evaluating-usability` (S2b) |
| Configuration | none for the backend; a dev proxy in `frontend/angular.json` only if `TQ-023` option 1 | `creating-configuration-options` (not needed unless a value appears) |
| Infrastructure | none (serving the SPA and API from one origin is the deployment target's, `TQ-023`) | none |
| Security | personal data on the client (`BQ-010`), escaped rendering of server text, no token or name in logs; `security-engineer` applies | none (agent) |
| Tests | Vitest component and service tests, one per criterion; parity check of the status list; the Playwright journey is deferred | `writing-angular-tests`, `writing-playwright-e2e-tests` (deferred) |
| Docs | this spec, `INDEX.md`, `frontend/CLAUDE.md` if the conventions change | `updating-internal-docs` |

Pipeline suggestion for R3: full lane; requirements-analyst done; `ux-usability-specialist` then `solution-architect` (S2b, S3); `code-engineer`; `quality-guardian` and `regression-detective`; `test-automator`; `security-engineer`; docs by `documentation-curator`.

### Open questions raised by R3

| Record | Decider | For R3 | Recommended option |
|--------|---------|--------|--------------------|
| `BQ-011` waiver of the VS-001 dependency for R3 | product-owner | answered 2026-11-28, option 1: `OD-035` | 1: grant the exception for R3 only, as `OD-006` and `OD-008` |
| `BQ-010` GET and client storage of the customer name | privacy-owner | answered 2026-11-28, option 1 (the merge condition is met) | 1: GET as built, name kept in memory only |
| `BQ-012` time zone shown for the created time | product-owner | answered 2026-11-28, option 1 | 1: UTC, labelled |
| `TQ-023` same origin or CORS, readable `Retry-After` | tech-lead | answered 2026-11-28: end state option 1, R3 builds under option 3 | 1 as end state; build under 3 |
| `TQ-024` where the token comes from | tech-lead | answered 2026-11-28, option 1 | 1: no sign-in flow in R3 |

## S2b UX (R3)

Approved 2026-11-28 (owner delegation). ux-usability-specialist, `evaluating-usability` define pass; the owner can revisit it. Sources: criteria 10-31 and WA-1 to WA-13 (this spec); records `OD-002`, `OD-003`, `OD-005`, `OD-010`, `OD-011`, `OD-013`, `OD-021`, `OD-029`, `OD-034`, `BQ-010`, `BQ-012`, `BQ-013`, `BQ-014`, `BQ-015`, `TQ-023`, `TQ-024`; chunks `BC-001`, `BC-005`; `frontend/CLAUDE.md`, the `frontend` skill, `frontend/src/styles.css`, `orders.component.ts`. Example data only in the mockup. In the mockup, the labels "proposed, question Q1" and "question Q2" refer to `BQ-013` and `BQ-014`, now answered.

### User, task, frequency

| Item | Value | Basis |
|------|-------|-------|
| User | Internal staff (any authenticated user) | `BQ-015` option 1, `OD-011` |
| Task | Find one order or a small set by customer name, status or created day | spec Goal, `OD-002` |
| Frequency | Several times a day, mostly desktop, usable at 320 px | `BQ-015` option 1 |
| Success | The wanted order is visible in the table without paging through everything | spec Goal |
| Cost of error | Low (read only); the risk is a wrong conclusion from rows that do not match the filters the user believes are applied | WA-13, UXA-2, UXA-10 |

### Flow (interactions)

| Task | Steps | Count |
|------|-------|-------|
| Find by name | type in Customer name, Enter | 2 |
| Name, status and dates | type, choose status, two dates, Enter or Search orders | 5 |
| Next page | Next | 1 per page |
| Start over | Clear filters (also sends the request, criterion 28) | 1 |
| Recover from an error | Try again (criterion 24) | 1 |

One screen, inline; no modal or panel (no router, no detail view in the task).

### Layout (top to bottom, one column)

| Region | Element | Notes |
|--------|---------|-------|
| Page title | `h1` "Orders (example)" | existing in `app.ts`, unchanged |
| Filters | `<form role="search" aria-label="Filter orders">`, no `action` or `method` | grid `repeat(auto-fit, minmax(13rem, 1fr))`: four columns wide, one narrow; action row below |
| Results heading | `h2` "Results", `tabindex="-1"` | focus target when a focused control disappears |
| Status line | `<p role="status">` | loading, count and position, empty messages |
| Alert | `<div role="alert">` | every alert-level message and Try again |
| Empty box | `div` | hint and next action for the empty states |
| Table | `div role="region" aria-labelledby=<caption id> tabindex="0"` (horizontal scroll) around `table` with `caption` | columns Customer, Total, Status, Created (UTC) |
| Paging | `<nav aria-label="Pages">`: Previous, "Page p of N", Next | data state only |

### Components and tokens

| Item | Decision |
|------|----------|
| Component | Extend `OrdersComponent`: typed reactive form, signals for typed filters, applied filters, page and view state; no new shared component (one consumer, `frontend` skill reuse first) |
| Controls | Native `input type="text"`, `select`, `input type="date"` (WA-3), `button` |
| Customer name input | `autocomplete="off"`, `spellcheck="false"`: the browser's form history keeps no name (criterion 29, `BQ-010`) |
| Submit | Prevents default; the page URL never changes (criterion 29) |
| Status labels | Wire value with the first letter upper-cased (`paid` -> "Paid") in the select and the table; no label map, `BC-001` terms (`OD-021`) |
| Total | Two fraction digits, `en-US` grouping (`1,250.00`), right-aligned, tabular figures, no currency (two fraction digits: `BC-005`; `en-US` grouping: a design choice, WA-10, P-3) |
| Created | `<time datetime="{createdAt}">`, shown `yyyy-MM-dd HH:mm` in UTC, a named UI constant (`BQ-012` option 1, WA-11) |
| Count and page numbers | `en-US` grouping (`1,234`) |
| New tokens in `styles.css` (light) | `--color-border #767676` (4.5:1 on white), `--color-rule #d0d0d0` (decorative), `--color-surface #f4f5f7`, `--color-accent #0b57d0` (6.4:1 with white text), `--color-on-accent #ffffff`, `--color-focus #0b57d0`; existing `--color-error #b00020` (7.3:1) and `--color-muted #5f6368` (6.0:1) pass |
| Dark tokens | Mockup only; the app has none (deferred) |
| Targets | Controls at least 2.75rem (44 px) high; focus ring 3 px outline in `--color-focus` |

### Microcopy (exact; the mockup uses the same strings)

| Element | Text |
|---------|------|
| Labels | `Customer name`, `Status`, `Created from (UTC date)`, `Created to (UTC date)` (criteria 11, 13, `BQ-012`) |
| Name hint (`aria-describedby`) | `Matches any part of the name. Not case-sensitive.` (`OD-003`) |
| Date hint (`aria-describedby` on both dates) | `Dates are UTC days. Both dates are included.` (`OD-005`, criterion 7) |
| Status options | `All statuses` (value blank), `Draft`, `Placed`, `Paid`, `Shipped`, `Closed` |
| Buttons | `Search orders` (submit), `Clear filters`, `Try again`, `Go to page 1`, `Previous`, `Next` |
| Not applied yet | `Your changes are not applied yet. Search to apply them.` |
| Loading | `Loading orders...` (existing text, unchanged) |
| Count, no filter | `{n} orders. Page {p} of {N}.` / `1 order. Page 1 of 1.` |
| Count, filtered | `{n} orders match the filters. Page {p} of {N}.` / `1 order matches the filters. Page {p} of {N}.` |
| Paging position | `Page {p} of {N}`; N = ceil(totalCount / pageSize) from the response, minimum 1 |
| Caption | `Orders, newest first` (`OD-010`) |
| Column headers | `Customer`, `Total`, `Status`, `Created (UTC)` |
| Empty, no filter | `No orders yet.` (criterion 15, exact) |
| Empty, filtered | `No orders match these filters.`; hint `Check the customer name, or widen the date range.`; button `Clear filters` |
| Empty, page past the end | `There are no orders on this page.`; button `Go to page 1` |
| Field-level 400 summary | `The search was not run. Fix the marked filters and search again.` |
| Field-level 400, per field | The server's message, rendered as text (criterion 17, `BQ-014`) |
| Alert-level 400 | The server's messages, one paragraph each; no `errors` object: `Orders could not be loaded.` (criterion 18, `BQ-014`) |
| 429 | `Too many requests were made. Wait {N} seconds, then try again.` (`Wait 1 second`); no readable `Retry-After`: `Too many requests were made. Wait a moment, then try again.` |
| 503 | `The service is temporarily unavailable. Wait {N} seconds, then try again.`; without: `The service is temporarily unavailable. Wait a moment, then try again.` |
| 401 | `You are not signed in, so orders cannot be shown.` |
| 403 | `You do not have permission to see orders.` |
| Other | `Orders could not be loaded.` (criterion 23, exact) |
| Incomplete date | `Enter a full date, or clear the field.` (`BQ-013`) |

### State matrix

| State | Trigger | Rows and paging already shown | Action | Focus | Announced by | Basis |
|-------|---------|-------------------------------|--------|-------|--------------|-------|
| Initial loading | first `GET page=1` | none | none | not moved | status line | criteria 10, 14 |
| Loading with rows | any request while rows are shown | kept, `aria-busy="true"` on the table region, dimmed; Search and paging stay enabled | none | not moved | status line `Loading orders...` | criterion 14, UXA-1 |
| Data | 200 with items | table and paging | Previous, Next | not moved | status line (count, position) | criteria 13, 25 |
| Empty, no filter | 200, `totalCount` 0, nothing applied | none | none | not moved | status line | criterion 15 |
| Empty, filtered | 200, `totalCount` 0, a filter applied | none | Clear filters | after Clear: Customer name | status line | criteria 16, 28 |
| Page past the end | 200, no items, `totalCount` > 0, page > 1 | none | Go to page 1 | after it: Results heading | status line | criterion 26 |
| Field-level 400 | key `customerName`, `status`, `createdFrom` or `createdTo` | hidden; applied filters stay the last successful ones | none | first invalid field (DOM order) | summary in `role="alert"`; field message via `aria-describedby` | criterion 17, UXA-2 |
| Alert-level 400 | key `page`, `pageSize`, another key, or no `errors` | kept, including the earlier page number | none | not moved | alert | criterion 18, UXA-4 |
| Mixed 400 | field keys plus other keys | as field-level | none | first invalid field | alert: summary then the other messages | criteria 17, 18 |
| 429 | 429 with or without `Retry-After` | replaced by the error | Try again | after Try again: Results heading | alert | criterion 19, UXA-3, UXA-7 |
| 503 | 503 with or without `Retry-After` | replaced | Try again | as 429 | alert | criterion 20 |
| 401 | 401 | replaced | none in R3 (no sign-in flow, `TQ-024`) | not moved | alert | criterion 21 |
| 403 | 403 | replaced | none in R3 (role seam, `OD-011`) | not moved | alert | criterion 22 |
| Other | 500, network error, invalid body | replaced | Try again | after Try again: Results heading | alert | criteria 23, 24 |
| Not applied yet | typed filters differ from applied, and no field-level 400 or incomplete-date error is shown (P-4) | kept | hint next to Search | not moved | not live (static hint) | UXA-10, P-4 |
| Incomplete date | `validity.badInput` on a date input at submit | hidden; no request is sent | none | that date field | alert summary and field message | `BQ-013` |

The filter form stays usable in every state. Clear filters is visible while a control is non-blank or a filter is applied (criterion 28).

### Focus and keyboard

| Rule | Detail |
|------|--------|
| Tab order | Customer name, Status, Created from, Created to, Search orders, Clear filters (when shown), alert action (when shown), empty-state action (when shown), table region (scrollable, `tabindex="0"`), Previous, Next |
| Submit | Enter in the text or date inputs, or Search orders; focus does not move on success (criterion 12 as clarified by P-1) |
| Field errors | Focus moves to the first invalid field (server 400 or incomplete date) |
| Clear filters | From the form or the empty state: focus to Customer name |
| Vanishing control | If a state change hides or removes the focused element (Try again, Go to page 1, paging after an error), focus first moves to the Results heading |
| Paging at a limit | Previous and Next use `aria-disabled="true"`: focusable, activation sends nothing; focus stays on Next at the last page (P-2) |
| No traps | No modal, no custom widget, no shortcut keys |

### Live regions and ARIA

| Item | Rule |
|------|------|
| Status line | One persistent `<p role="status">` (polite) for loading, count, position and empty messages; rendered from first paint, never inside an `@if` |
| Alert | One persistent `<div role="alert">`, never inside an `@if` and never `display:none`; only its inner box comes and goes; cleared when each request starts |
| Invalid field | `aria-invalid="true"` and `aria-describedby` = hint id plus error id; both cleared on the next submit or Clear filters |
| Busy | `aria-busy="true"` on the table region while a request runs over shown rows |
| Table | `caption`; `th scope="col"` |
| Escaping | Customer names and server messages via interpolation only, never `innerHTML` (criteria 13, 17) |

### Responsive

| Width | Behaviour |
|-------|-----------|
| >= 52rem | Four filter columns in one row |
| < about 28rem, down to 320 px | One filter column; buttons full width; hints wrap |
| Table at 320 px | Customer wraps, Total and Created do not; the table scrolls horizontally inside its named, focusable region (data-grid exception to reflow); Status and Created (UTC) start off-screen; the page itself never scrolls horizontally |
| Header | Column headers do not freeze (sticky is inert inside the scroll wrapper); deferred, a page holds at most the server page size |
| Zoom and motion | No animation, `prefers-reduced-motion` respected; reflow at 200 % zoom (not verified, see Not reviewed) |

### S2b working decisions (reversible)

| Id | Decision | Why |
|----|----------|-----|
| UXA-1 | Search orders stays enabled while a request runs; newest wins | criterion 14 covers it; a disabled button loses focus and blocks fixing a typo |
| UXA-2 | A field-level 400 (or an incomplete date, `BQ-013`) hides the old rows and the paging | rows for the earlier filters would read as results for the rejected ones (WA-13) |
| UXA-3 | 429, 503, 401, 403 and other errors replace the rows ("error state", criteria 19-23); only the alert-level 400 keeps them (criterion 18) | one rule per class of error |
| UXA-4 | The alert-level 400 offers no Try again | the same request returns the same 400 |
| UXA-5 | Field errors stay until the next submit or Clear filters. [Note 2026-12-15, `BQ-030`, VS-001 R4: one exception. A refresh started by the VS-001 create form clears the alert and the field mark even while a field error or an incomplete date shows, so the new order is visible; the hint rule is in the State model (R3) note under the View rules table] | simplest model; the next submit re-validates |
| UXA-6 | The paging bar shows even on a single page | stable layout; criterion 25 |
| UXA-7 | `Retry-After` is shown as fixed seconds; no countdown; Try again never disabled | WA-7; the header may be unreadable (`TQ-023`), so the "a moment" wording is the common case |
| UXA-8 | Status label = wire value, first letter upper-cased | `BC-001` terms; no second vocabulary |
| UXA-9 | Name input `autocomplete="off"`; the form never navigates | criterion 29, `BQ-010` |
| UXA-10 | The "not applied yet" hint shows while typed filters differ from applied. [Amended 2026-11-28, review round 2 (R2-2), P-4: the hint is hidden while `error.kind` is `fields` or `incomplete-date`] | recognition over recall; paging uses applied filters (WA-12). [Amended 2026-11-28, R2-2: paging uses the query of the page currently shown (criterion 25, WA-12 as clarified)] |

### Clarifications of criteria (accepted 2026-11-28, owner delegation)

| Id | Criterion | Accepted text |
|----|-----------|---------------|
| P-1 | 12 | "Enter in a field" covers the text and date inputs; a native `select` does not submit on Enter in every browser, so the status filter is applied with Search orders or Enter in another field |
| P-2 | 25 | "Disabled" for Previous and Next means `aria-disabled="true"`: the button stays focusable and activating it sends nothing; tests assert `aria-disabled`, not the `disabled` property |
| P-3 | 13, WA-10 | The total is shown with two fraction digits (`BC-005`) and `en-US` grouping (a design choice; `BC-005` names no locale), still with no currency |
| P-4 | UX-7, state matrix "Not applied yet" (added 2026-11-28, R3 design review DR-1) | The not-applied hint is hidden while the screen shows a field-level 400 or an incomplete-date error (`error.kind` is `fields` or `incomplete-date`): the alert already says the search was not run. Otherwise it shows while the typed filters differ from the applied ones |
| P-5 | 12 (added 2026-11-28, R3 design review DR-6) | Exactly one request is sent on submit, except when a date input reports `validity.badInput` (`BQ-013`), when none is sent |

Decided by the owner's delegation on 2026-11-28: `BQ-013` (option 1: on an incomplete or impossible date, flagged by the browser's `validity.badInput`, the screen stops the search, shows `Enter a full date, or clear the field.` next to the field and focuses it; no format literal, no date-order rule; this is the one client rule beyond WA-3 and criterion 17); `BQ-014` (option 1: server validation text shown as is in R3, wording revisited in a later rung); `BQ-015` (option 1: internal staff, several times a day, mostly desktop, usable at 320 px).

### UX acceptance criteria (add to 10-31)

| # | Criterion | Test |
|---|-----------|------|
| UX-1 | From load, finding an order by name takes at most 2 interactions (type, Enter) | component |
| UX-2 | Every state-matrix row is reachable and shows its exact text; each error state except 401 and 403 offers its stated action | component |
| UX-3 | After a field-level 400, the first invalid field has focus, `aria-invalid="true"` and an accessible description containing the server message | component |
| UX-4 | After Clear filters, Customer name has focus; after Try again or Go to page 1, the Results heading has focus; focus is never left on `body` after a control disappears | component |
| UX-5 | On the last page, Next has `aria-disabled="true"`, keeps focus, and activating it sends no request | component |
| UX-6 | The `role="status"` and `role="alert"` containers exist from first render and are never removed | component |
| UX-7 | While typed filters differ from applied, `Your changes are not applied yet. Search to apply them.` is visible; after a submit it is not. [Amended 2026-11-28, P-4: the hint is also hidden while a field-level 400 or an incomplete-date error is shown. Amended again 2026-11-28, local AI review round 1: that error stays until the next submit or Clear filters (UXA-5), so the hint stays hidden until then; an edit alone does not bring it back. Note 2026-12-15, `BQ-030`, VS-001 R4: after a refresh started by the VS-001 create form clears such an error, the hint also follows the rule in the State model (R3) note under the View rules table] | component |
| UX-8 | Customer name has `autocomplete="off"`; after a search `location.href` is unchanged | component |
| UX-9 | At a 320 px viewport the document has no horizontal scroll; the table region is focusable and named by its caption | Playwright (deferred with the journey, `TQ-024`). [Updated 2026-11-28, RD-2: a Playwright rung with `page.route` mocks (`OD-036`); the authenticated journey waits for the token source (`TQ-024`)] |
| UX-10 | Axe scan of each state: no serious or critical violation | Playwright + axe (deferred) |
| UX-11 | Text contrast >= 4.5:1; control borders and focus ring >= 3:1 with the tokens above | review |
| UX-12 | Status cells and options read "Draft" ... "Closed"; totals show two decimals; created times read `yyyy-MM-dd HH:mm` UTC | component |
| UX-13 | Given a date input whose `validity.badInput` is true, when the user submits, then no request is sent, `Enter a full date, or clear the field.` is shown next to that field (linked by `aria-describedby`), the summary is in the alert, and the field has focus (`BQ-013`) | component |

### Deferred

| Item | Revisit when |
|------|--------------|
| Dark theme tokens (dark values exist in the mockup only) | the owner asks |
| Remembering the last filters, deep links | `BQ-010`, WA-2 revisit |
| User-facing wording of the server messages | the later rung named in `BQ-014` |
| Frozen header or first column; stacked-card layout at narrow widths | a recorded need |
| Live countdown for `Retry-After` | a recorded need |
| Real-user test of the task | before release, with internal staff (`BQ-015`) |

### Not reviewed

Screen readers (NVDA, JAWS, VoiceOver); `badInput` behaviour in Firefox and Safari; 200 % zoom; axe scan; focus moves other than the scripted field-level 400; states rendered only by reading the script (loading, loading with rows, page past the end, 503, 401, 403, other, incomplete date); real users. Rendered in headless Chromium: light at 1280, dark at 360, and the field-level 400, 429, empty with filters, alert-level 400 and data (320 px) states.

## S3 Design (R3)

Designed 2026-11-28 by `solution-architect` against baseline `7aec2f7` plus the uncommitted R3 records and this spec. Scope: criteria 10-31, UX-1 to UX-13, WA-1 to WA-13, UXA-1 to UXA-10, P-1 to P-3. R1 and R2 are unchanged. Skills: `frontend`, `creating-angular-api-clients`, `managing-state-with-signals`, `writing-angular-tests`, `verifying-cross-file-coupling`, `creating-xunit-tests` (parity test only).

Pipeline: full lane (new screen on personal data) · requirements-analyst done (S1, S2) · ux-usability-specialist done (S2b), joins the review pair for the UI · code-engineer -> quality-guardian || regression-detective -> test-automator · security-engineer applies (personal data on the client, auth state; see Security notes) · infrastructure-engineer skip (no resource; `TQ-023` R3 builds under option 3) · docs: `frontend/CLAUDE.md` (one row), this spec and the `INDEX.md` row in the R3 PR · Alignment Gate: applies (`frontend/src/`, `tests/`).

Pickup condition: `OD-035` (see S5). No backend product code changes. [Updated 2026-11-28, review round 1 (doc review DR-1 to DR-10, security review SEC-001 to SEC-003, owner delegation): R3 adds two backend hardening steps (`TQ-025`, answered), so the Alignment Gate also covers `src/Api/`, and `security-engineer` reviews both; clarifications P-4 and P-5; test ids renamed `PT-`, `SV-`, `RS-`, `CM-`, `IT-`; the deferred and review-only coverage cites `OD-036`; added skills `backend`, `writing-integration-tests`] [Updated 2026-11-28, review round 3: the cache-header step is `TQ-025` and the JWT step is `TQ-026`]

### Alignment check (steps 1-5, R3 design)

| Step | Result |
|------|--------|
| 1 Scope | criteria 10-31 and UX-1 to UX-13; chunks `BC-001`, `BC-005` |
| 2 Re-fetch | `chunk` `BC-001` (six states, five built, `cancelled` later), `BC-005` (two fraction digits, one currency per order). `search` "order list screen search filter status total amount display" (no topic): `BC-005`, `BC-001`, `BC-003` and framework `QF-*` chunks, none on a screen; `search` "screen error message retry signed in user interface" (topic `orders`): `BC-001` only. `graph_traverse` `BC-001`: `BC-002`, `BC-003`, `BC-004` (invoices, refunds, shipments; none on listing). `stats`: 39 chunks, 3 in the `orders` topic |
| 3 Recall | `get` (MCP): `OD-002`, `OD-003`, `OD-005`, `OD-010`, `OD-012`, `OD-013`, `OD-015`, `OD-018`, `OD-019`, `OD-021`, `OD-025`, `OD-029`, `OD-030`, `TQ-017`. Read from `questions/records` (files, this session): `OD-034`, `OD-035`, `BQ-010` to `BQ-015`, `TQ-023`, `TQ-024`. `search`: "Angular error interceptor ApiError problem details frontend", "order screen paging newest request wins Retry-After display": no frontend decision beyond these. `open`: `TQ-017` only |
| 4 Classify | table below |
| 5 Resolve | no Contradicted or Missing item; the KB-silent items proceed, marked "unverified in KB" |

| Behaviour | Source | Class |
|-----------|--------|-------|
| Three filters, no amount, no sort control | `OD-002`, `OD-015`, `OD-010` | Confirmed |
| Status choices: the five built states, lowercase on the wire, no `cancelled` | `BC-001`, `OD-013`, `OD-021` | Confirmed |
| Name is a case-insensitive substring; special characters literal | `OD-003`; criterion 8 | Confirmed (`OD-003`); literal matching: KB silent |
| UTC days, both bounds inclusive; created time shown in UTC | `OD-005`, `BQ-012` | Confirmed |
| Total with two fraction digits, no currency | `BC-005`, `OD-015`, P-3 | Confirmed |
| Newest first; the screen does not sort | `OD-010` | Confirmed |
| camelCase error keys; server text shown as is | `OD-019`, `BQ-014` | Confirmed |
| 429 and 503 with `Retry-After` in whole seconds; none on the concurrency 429 | `OD-018`, `OD-025`, `OD-029`; code `OrdersRateLimit`, `DatabaseTimeoutProblem` | Confirmed |
| Name in memory only | `BQ-010`, `OD-012` | Confirmed |
| No sign-in flow; 401 state | `TQ-024` | Confirmed |
| Incomplete date stops the search | `BQ-013` | Confirmed |
| Users are internal staff | `BQ-015` | Confirmed |
| Search on submit, no URL state, no page size, newest wins, manual retry, state transitions, focus rules | WA-1 to WA-13, S2b | KB silent (unverified in KB) |
| `Cache-Control: no-store` on the `/api/orders` group (added 2026-11-28) | `TQ-025` (answered, option 1; read in review round 2) | Confirmed |
| No JWT error details outside Development (added 2026-11-28) | `TQ-026` | Confirmed (option 1, answered 2026-11-28) |
| Deferred e2e coverage (added 2026-11-28) | `OD-036` | accepted risk (tech-lead, expires 2027-05-28) |

The step 6 record travels to the R3 PR under `Alignment check`.

### Decision summary (R3)

| Decision | Chosen | Rejected and why |
|----------|--------|------------------|
| Where state lives | Signals in `OrdersComponent` | A store service: one consumer (`managing-state-with-signals`, "When NOT to Add a Store"); NgRx: no recorded need (`frontend/CLAUDE.md`) |
| Request pipeline | One `Subject<OrderListQuery \| null>` piped through `switchMap(q => q === null ? EMPTY : defer(() => api.list(q)).pipe(map(toOutcome), catchError(toFailure)))`, with `takeUntilDestroyed()`. `switchMap` cancels the older request, so the newest wins (criterion 14, WA-9). `defer` turns a synchronous throw while the request is built into an error of the inner observable, which `catchError` maps to `failed`: for example the `URIError` that `encodeURI` throws for a lone surrogate in the name. `null` is the cancel signal: the incomplete-date path pushes it, so the request in flight is cancelled too (DR-4, DR-10) | `httpResource`/`rxResource`: reading `value()` in the error state throws (the "Resource is currently in an error state" error of the installed `@angular/core`), so the rows kept through an alert-level 400 (criterion 18) need a copy anyway; Try again and Clear must re-send an identical query, and the error headers are needed. A `catchError` on the outer stream: the first error would end the stream and Try again would do nothing |
| Error mapping | A feature-local pure function `classifyOrdersError(error: unknown): OrdersError` (union below) | The app-wide error interceptor with one `ApiError` that `creating-angular-api-clients` describes: that shape has no `errors` keys and no `Retry-After`, it would change every request, and there is one consumer. A deliberate deviation from the skill: move it to `core/` when a second feature needs it |
| Success body | `isOrderPage(body: unknown)` guard on the 200 answer; failure is the "other" state (criterion 23) | Trusting the generic type: under `TQ-023` option 3 a 200 carrying an HTML page from a server or proxy is plausible, and an unparseable `createdAt` makes the `date` pipe throw during rendering |
| Query encoding | The built-in `HttpParams` with its default `HttpUrlEncodingCodec`. In the installed `@angular/common` 22.3.0 its `standardEncoding` is `encodeURI(v)` plus `encodeURIComponent` for `&`, `+` and `#`, so `+` reaches ASP.NET Core as `%2B`, not as a space (criterion 8); `=`, `;`, `,`, `/` stay literal (ASP.NET Core splits pairs on `&` and a pair at its first `=`; not probed in this session). Test SV-4 pins it against a future Angular change | A custom codec: no present need (Design Principle 5) |
| Browser HTTP cache (SEC-001, `TQ-025`) | The client sends the list request with `cache: 'no-store'`. The installed `@angular/common` 22.3.0 uses `FetchBackend` by default with `provideHttpClient()` and passes `req.cache` to `fetch`. The API also answers `Cache-Control: no-store` on the `/api/orders` group: one group-level endpoint filter that sets `CacheControlHeaderValue.NoStoreString` before the handler runs | A response header only: older or misconfigured caches are not the client's control. A client option only: other clients of the API would still be cacheable. An Options key: the value is a protocol constant |
| JWT error details (SEC-003, `TQ-026`) | `jwt.IncludeErrorDetails = env.IsDevelopment();` (details only in Development) in the existing `Configure` of `src/Api/Program.cs`, extended to `Configure<IOptions<AuthOptions>, IHostEnvironment>((jwt, auth, env) => ...)` so the environment is injected rather than captured from `builder.Environment` and the `UseEnvironment` of the IT-3 factories applies reliably; `WWW-Authenticate` carries no `error_description` outside Development. [Corrected 2026-11-28, pre-push gate QG-1 / RD-1: an earlier draft had the inverted form] | An Options key: no deployment needs to vary it |
| Values sent | A blank value (`value.trim() === ''`) is omitted; a non-blank value is sent as typed | Trimming on the client: the server trims (`OrderListFilter.Parse`, `OD-021`), and criterion 17 forbids client rules |
| Form | Typed Reactive Form, `nonNullable` controls (`frontend/CLAUDE.md`, Forms) | Signal forms: not the recorded convention; template-driven forms: untyped |
| Formatting | Built-in pipes: `number:'1.2-2':'en-US'`, `date:'yyyy-MM-dd HH:mm':'UTC'`, `titlecase`; `formatNumber` for counts | Hand-written formatters or a status label map (UXA-8, Design Principle 5) |
| Status and key parity (criterion 30, WA-4) | An xUnit test in `tests/Api.UnitTests` reads `frontend/src/app/features/orders/models.ts` and compares `ORDER_STATUSES` with `OrderStatuses.All` and `FILTER_KEYS` with the `OrderListFilter` key constants | A Vitest spec that reads `Order.cs`: needs `node:fs` under the Angular unit-test builder (unverified) and `@types/node` (a new dependency). Review only (`verifying-cross-file-coupling` C1): WA-4 asks for a test |
| Template files | `templateUrl` and `styleUrl` (`orders.component.html`, `orders.component.css`) | An inline template of more than 100 lines |
| Configuration | None: no Options key, no page size, no dev proxy, no CORS; the `TQ-025` header uses a protocol constant and the `TQ-026` setting the host environment | A dev proxy: `TQ-023` decides it with the deployment target |

### Simplicity statement (R3)

| Item | Why it is needed |
|------|------------------|
| `models.ts` additions | The contract mirror (criteria 11, 17, 30): the filter shape, `ORDER_STATUSES`, `FILTER_KEYS` |
| `orders-response.ts` (two functions and one type) | One reason to change: how API answers are read. It is pure and unit-tested, and keeps status-code branching out of the template. Not a layer |
| Typed error mapping (`OrdersError` union) | Yes. Seven outcomes have different texts, actions and row rules (criteria 17-23, UXA-3); the union makes the template `@switch` exhaustive |
| Parity test | WA-4, criterion 30 |
| `Cache-Control` endpoint filter, `IncludeErrorDetails` line | `TQ-025` (SEC-001) and `TQ-026` (SEC-003); one filter on the existing group, one line in the existing JWT `Configure` |
| Store service, router, shared component, interceptor, custom query codec, problem-details interface, Options key, new dependency, dev proxy | none. The readiness input suggested a problem-details type; the body is untrusted and narrowed from `unknown`, and only `errors` is read |

Deferred: Playwright journey, keyboard journey, UX-9 and UX-10 (`TQ-024`; accepted risk `OD-036`: no e2e suite yet, a Playwright rung to follow); URL and state persistence (WA-2, `BQ-010`); page-size choice (WA-5); dev proxy and same-origin serving (`TQ-023`); app-wide error interceptor (second consumer); dark tokens, frozen header, live countdown (S2b Deferred).

Effort: R3 is about the size of R1 and R2 together. The architect's input for the `INDEX.md` Effort score is 3 (priority (6 + 4 + 0) / 3 = 3.33). It is not applied here; the slice is already `In progress`, so the pickup order is unchanged. [Updated 2026-11-28, DR-8: applied in "Priority inputs (R3)"]

### Contract (R3)

`models.ts` (names are binding; `OrderResponse` and `PagedResponse` unchanged, `status` stays `string` because `Dtos.cs` has a `string` and `cancelled` is coming, `OD-013`):

```typescript
// Mirrors src/Api/Features/Orders/Dtos.cs; change both in the same PR.
export interface OrderResponse { id: string; customerName: string; totalAmount: number; status: string; createdAt: string }
export interface PagedResponse<T> { items: T[]; page: number; pageSize: number; totalCount: number }

// OrderStatuses.All (Order.cs) and the OrderListFilter keys (Dtos.cs); checked by tests/Api.UnitTests/OrdersFrontendParityTests.cs. Keep each on one line.
export const ORDER_STATUSES = ['draft', 'placed', 'paid', 'shipped', 'closed'] as const;
export const FILTER_KEYS = ['customerName', 'status', 'createdFrom', 'createdTo'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type FilterKey = (typeof FILTER_KEYS)[number];

/** Filter parameters of the GET /api/orders list handler (OrdersEndpoints.cs); '' means no filter. */
export interface OrderListFilters { customerName: string; status: OrderStatus | ''; createdFrom: string; createdTo: string }
export interface OrderListQuery extends OrderListFilters { page: number }
export const NO_FILTERS: Readonly<OrderListFilters> = { customerName: '', status: '', createdFrom: '', createdTo: '' };
```

[Updated 2026-11-30, VS-001 R2: `OrderResponse` also has a required `currency: string`, after `totalAmount`; the snippet above is the R3 contract as designed (`BQ-017`).]

Query building, `OrdersApiService.list(query: OrderListQuery): Observable<PagedResponse<OrderResponse>>`:

| Rule | Detail |
|------|--------|
| URL | `${API_BASE_URL}/orders`; the base URL comes from the token, `/orders` is the resource path constant |
| `page` | always sent, from `query.page` |
| `pageSize` | never sent (WA-5); the literal 20 and the parameter are removed |
| Filters | for each key of `FILTER_KEYS` in that order: skip when `query[key].trim() === ''`, else `params.set(key, query[key])` (as typed) |
| Encoding | `new HttpParams()` with the default codec (Decision summary) |
| Cache | `cache: 'no-store'` on the `list()` request (`http.get<…>(url, { params, cache: 'no-store' })`; SEC-001, `TQ-025`, criterion 29) |
| Example | `{ page: 1, customerName: 'a+b & 50%', status: 'paid', createdFrom: '2026-11-01', createdTo: '' }` gives `/api/orders?page=1&customerName=a%2Bb%20%26%2050%25&status=paid&createdFrom=2026-11-01` |
| Errors | not caught or remapped in the service (`creating-angular-api-clients`) |

Error classification, `classifyOrdersError(error: unknown): OrdersError` in `orders-response.ts`:

```typescript
export type FieldErrors = Partial<Record<FilterKey, readonly string[]>>;
export type OrdersError =
  | { kind: 'fields'; fieldErrors: FieldErrors; otherMessages: readonly string[] }
  | { kind: 'request'; messages: readonly string[] }
  | { kind: 'rate-limited'; retryAfterSeconds: number | null }
  | { kind: 'unavailable'; retryAfterSeconds: number | null }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'failed' };
```

| Input | Result | Criterion |
|-------|--------|-----------|
| not an `HttpErrorResponse` | `failed` | 23 |
| 400 and `error.error.errors` is an object with at least one `FILTER_KEYS` key holding at least one string | `fields`: the string messages per filter key; `otherMessages`: the string messages of every other key, in body order | 17 (mixed: 17, 18) |
| any other 400 (`page`, `pageSize` or another key only; no `errors`; a non-JSON body) | `request`: the string messages of every key, possibly none | 18 |
| 401 | `unauthenticated` (no body read, the shape is not relied on) | 21 |
| 403 | `forbidden` | 22 |
| 429 | `rate-limited`, `retryAfterSeconds` | 19 |
| 503 | `unavailable`, `retryAfterSeconds` | 20 |
| anything else (status 0, 404, 500, 502, 504, a JSON parse failure on a 200) | `failed` | 23 |

Rules: `errors` is read with bracket access (`noPropertyAccessFromIndexSignature`); a non-string entry is ignored; `title` and `detail` are never shown. `retryAfterSeconds` is `error.headers.get('Retry-After')`, accepted only when it matches `^\d+$`, is a safe integer and is at least 1; an HTTP-date, `0`, an absent header or an unreadable one (cross-origin, `TQ-023`) gives `null`, which shows the "Wait a moment" text.

`isOrderPage(body: unknown)`: an object whose `items` is an array, `page` and `pageSize` are integers of at least 1 and `totalCount` an integer of at least 0. Each item has string `id`, `customerName`, `status`, number `totalAmount`, and a string `createdAt` for which `Date.parse` is not `NaN`. Otherwise the outcome is `failed`. [Updated 2026-11-30, VS-001 R2: each item also needs a string `currency` (`BQ-017`).]

### State model (R3)

Component signals: `typed` (the form value, `toSignal(form.valueChanges.pipe(map(() => form.getRawValue())), { initialValue })`), `applied: OrderListQuery` (starts `{ page: 1, ...NO_FILTERS }`), `shown: { query; response } | null` (last successful answer), `showRows: boolean`, `loading: boolean`, `error: ScreenError | null`, where `ScreenError = OrdersError | { kind: 'incomplete-date'; fieldErrors: FieldErrors }` (the one client-side error, `BQ-013`). [Added 2026-12-15, `BQ-030`, VS-001 R4: the private signal `incompleteDateKept: boolean` (starts false).] Everything else is `computed`, apart from the `requests` subject.

`send(query)`: [Added 2026-12-15, `BQ-030`: first keep `incompleteDateKept` only while it was set and a date input still reports `badInput`;] set `applied` to the query, `loading` to true and `error` to null (the alert box empties, as the Live regions rule requires), then `requests.next(query)`. [Added 2026-12-15, `BQ-030`: `refresh()` sets `incompleteDateKept` after `send`, from the `badInput` state read before it. `recheckIncompleteDate()` runs on blur of both date inputs and, only while the flag is set, sets it to the current `badInput` state.] `stopForIncompleteDate(keys)`: `requests.next(null)` (cancels the request in flight, DR-10), `loading` to false, `showRows` to false, `error` to `incomplete-date` with `Enter a full date, or clear the field.` on each flagged date key; `applied` unchanged.

| Outcome | `applied` | `shown` | `showRows` | `error` | Focus |
|---------|-----------|---------|------------|---------|-------|
| 200 with a valid page | unchanged (equals the query) | the query and the response | true | null | element focused before the answer no longer connected: Results heading |
| 400 `fields` | back to `shown?.query ?? { page: 1, ...NO_FILTERS }` (criterion 17, state matrix) | unchanged | false | `fields` | first invalid field in DOM order (`afterNextRender` with the component injector, see Focus mechanics) |
| 400 `request` | back to `shown?.query ?? { page: 1, ...NO_FILTERS }` | unchanged | unchanged (rows and page stay, criterion 18) | `request` | not moved |
| 429 | unchanged: it holds the query of the failed request (a submit's filters at page 1, or the shown filters at the requested page), which Try again re-sends (criterion 24, DR-3) | unchanged | false | `rate-limited` | as for 200 |
| 503 | unchanged: the query of the failed request, re-sent by Try again (as 429) | unchanged | false | `unavailable` | as for 200 |
| `failed` (500, network, invalid body, a synchronous throw such as a lone-surrogate `URIError`) | unchanged: the query of the failed request, re-sent by Try again | unchanged | false | `failed` | as for 200 |
| 401, 403 | unchanged (no Try again) | unchanged | false | the kind | as for 200 |
| Incomplete date at submit (`BQ-013`), nothing sent; a request in flight is cancelled | unchanged | unchanged | false | `incomplete-date` | that date field |

Focus mechanics [added 2026-11-28, pre-push gate QG-3]: every focus move in the two tables, whether after an async outcome or after a click (Clear filters, Go to page 1, Try again), runs as `afterNextRender(fn, { injector: this.injector })`, with `private readonly injector = inject(Injector)` in the component. The function runs after the DOM reflects the new state, so a newly rendered field, `aria-invalid` attribute or heading exists when it is focused. The connected-element check of the 200 row runs inside the same callback. For Try again and Go to page 1 the move is scheduled in the click handler, before `send()`.

`loading` becomes false on every outcome. This reading satisfies criterion 27 ("the applied filters become the submitted values" at submit) and the state-matrix rule ("applied filters stay the last successful ones" after a field-level 400) together. Try again re-sends the request that failed, as criterion 24 says.

| Action | Sends | Focus |
|--------|-------|-------|
| Submit (Search orders, or implicit submission from a text or date input, P-1) | `{ page: 1, ...typed }` when no date input reports `badInput`; else nothing, through `stopForIncompleteDate` (criteria 12, 27, P-5) | not moved on success |
| Clear filters | `form.reset()`, then `{ page: 1, ...NO_FILTERS }` (criterion 28) | Customer name |
| Previous / Next | nothing when `aria-disabled="true"`; else `{ ...shown.query, page: shown.response.page - 1 }` or `+ 1`: the query of the page currently shown (criterion 25, WA-12). During a submit that is still loading over the shown rows, this request supersedes the submit (`switchMap`), and `applied` becomes the page request | stays |
| Go to page 1 | `{ ...shown.query, page: 1 }` (criterion 26) | Results heading, before sending |
| Try again | `applied()` (criterion 24) | Results heading, before sending |

[Note 2026-12-15, VS-001 R4] The component also has a public `refresh()` that the table above does not list. The app shell calls it after the VS-001 create form reports a success or an unknown outcome. It sends page 1 with the applied filters, not the typed ones, through `send`, and supersedes a request in flight (VS-001 Design, "Create form placement", and the R4 test list). Because `send` clears `error`, a refresh clears a `fields` or `incomplete-date` error; the not-applied hint then follows `BQ-030` (below the View rules table).

View rules (all `computed`):

| Element | Rule |
|---------|------|
| Status line (`<p role="status">`, always rendered) | `Loading orders...` while `loading`; else, when `showRows` and `shown`: the count text, `No orders yet.`, `No orders match these filters.` or `There are no orders on this page.` (S2b Microcopy; `filtered` is read from `shown.query`); else empty |
| Alert (`<div role="alert">`, always rendered; only the inner box comes and goes) | from `error`: `fields`: the summary, then `otherMessages`; `incomplete-date`: the summary; `request`: each message, or `Orders could not be loaded.` when none; `rate-limited` and `unavailable`: their texts with `Wait {N} seconds` / `Wait 1 second` / `Wait a moment` and Try again; `unauthenticated`, `forbidden`: text only; `failed`: `Orders could not be loaded.` and Try again |
| Field message | `fieldErrors[key]` of a `fields` or `incomplete-date` error, joined, in `<p id="{key}-error">`; the control gets `aria-invalid="true"` and `aria-describedby` = its hint id (the name and date inputs; the status select has none) plus the error id |
| Empty box | `showRows`, `shown`, no items, not `loading`: page past the end when `page > 1` and `totalCount > 0` (Go to page 1), else filtered (hint and Clear filters) or unfiltered (no action) |
| Table region | `showRows` and at least one item; `aria-busy="true"` while `loading` |
| Paging | with the table; `N = max(1, ceil(totalCount / pageSize))`; Previous `aria-disabled` when `page <= 1`; Next `aria-disabled` when `page * pageSize >= totalCount` |
| Not-applied hint | the typed filters differ from `applied` (blank equals `''`) [or, from 2026-12-15 (`BQ-030`), `incompleteDateKept` is set and a date input reports `badInput`], and `error.kind` is neither `fields` nor `incomplete-date` (P-4: the alert already says the search was not run) |
| Clear filters (form) | a typed or an applied filter is non-blank |

[Note 2026-12-15, `BQ-030`, VS-001 R4; scope corrected 2026-12-15] Not-applied hint for an incomplete date after a refresh from the create form. `refresh()` sets the private signal `incompleteDateKept` when a date input reports `validity.badInput` at that moment, whether or not an error was showing; an incomplete date with no refresh shows no hint. The hint then shows while the flag is set and a date input still reports `badInput`, besides the usual rule (typed filters differ from `applied`). It stays across Next, Previous, Go to page 1 and Try again, because they do not apply the date. It ends when the date is completed and searched, on Clear filters, or when the half-typed date is emptied and the input loses focus (the `(blur)` handler `recheckIncompleteDate()` on both date inputs; Chromium fires no input event when a half-typed date is emptied by keyboard). Completing the date without searching leaves the hint visible, because the typed filter then differs from `applied`. The P-4 exclusion in the "Not-applied hint" row still applies while a `fields` or `incomplete-date` error shows; the refresh has cleared that error, so it does not apply after it.

Named UI constants in the component: `DISPLAY_LOCALE = 'en-US'`, `TOTAL_FORMAT = '1.2-2'`, `CREATED_FORMAT = 'yyyy-MM-dd HH:mm'`, `CREATED_TIME_ZONE = 'UTC'`. Markup, ids, microcopy and tokens follow S2b exactly; status options come from `ORDER_STATUSES` with `titlecase`, plus `All statuses` (value `''`). [Updated 2026-12-15, VS-001 R4: `DISPLAY_LOCALE` and `TOTAL_FORMAT` now live in `frontend/src/app/features/orders/orders-response.ts`, shared by the list and the create form; `CREATED_FORMAT` and `CREATED_TIME_ZONE` stay in the component. The values are unchanged]

### Implementation plan for code-engineer (R3)

| Order | Task | Files | Skill | Depends on | Test |
|-------|------|-------|-------|------------|------|
| 1 | Add the S2b light tokens (`--color-border`, `--color-rule`, `--color-surface`, `--color-accent`, `--color-on-accent`, `--color-focus`) | `frontend/src/styles.css` | `frontend` | - | UX-11 (review) |
| 2 | Contract mirror as above | `frontend/src/app/features/orders/models.ts` | `creating-angular-api-clients`, `verifying-cross-file-coupling` | - | PT-1, PT-2 |
| 3 | Parity test: find the repository root by walking up from `AppContext.BaseDirectory` to `Quorum.slnx`; read `models.ts`; extract the quoted values of the `ORDER_STATUSES` and `FILTER_KEYS` lines; a missing file or line fails the test | `tests/Api.UnitTests/OrdersFrontendParityTests.cs` (new) | `creating-xunit-tests` | 2 | PT-1, PT-2 [Updated 2026-11-29: PT-1 to PT-3] |
| 4 | `list(query)` as above: no `pageSize`, `cache: 'no-store'` | `frontend/src/app/features/orders/orders-api.service.ts`, `orders-api.service.spec.ts` (new) | `creating-angular-api-clients`, `writing-angular-tests` | 2 | SV-1 to SV-6 |
| 5 | `classifyOrdersError`, `isOrderPage` | `frontend/src/app/features/orders/orders-response.ts` (new), `orders-response.spec.ts` (new) | `creating-angular-api-clients`, `writing-angular-tests` | 2 | RS-1 to RS-9 |
| 6 | Component: form, signals, pipeline (`defer`, `null` as the cancel signal), view rules, focus; template and styles moved to files | `frontend/src/app/features/orders/orders.component.ts`, `orders.component.html` (new), `orders.component.css` (new) | `frontend`, `managing-state-with-signals` | 1, 4, 5 | CM-1 to CM-36 [Updated 2026-11-29: CM-1 to CM-39] |
| 7 | Component tests; the three existing tests keep their intent (CM-2, CM-10, CM-19) | `frontend/src/app/features/orders/orders.component.spec.ts` | `writing-angular-tests` | 6 | CM-1 to CM-36 [Updated 2026-11-29: CM-1 to CM-39] |
| 8 | Backend hardening (SEC-001, `TQ-025`): on the `/api/orders` group, one `AddEndpointFilter` that sets `Cache-Control` to `CacheControlHeaderValue.NoStoreString` before calling the handler; a comment cites `TQ-025`. It covers every result the group's endpoints return: 200 (list, get by id), 201 (create), 400 validation problems and 404. [Updated 2026-11-28, review round 2: responses produced outside the filter chain may lack the header and carry no order data: binding failures raised before the filters run (for example a `BadHttpRequestException`, a 400 problem from the exception handler), the 401 of authentication, the 429 of the rate limiter and the 503 of the exception handler. Added 2026-11-29, R3 security review of the implementation: a 403 from the authorization middleware (unreachable today, `OD-011`) and, outside Development, a POST JSON binding-failure 400 written before the filters run] | `src/Api/Features/Orders/OrdersEndpoints.cs`, `tests/Api.IntegrationTests/OrdersEndpointsTests.cs` | `backend`, `writing-integration-tests` | - | IT-1, IT-2 [Updated 2026-11-29: IT-1, IT-2, IT-5, IT-6] |
| 9 | Backend hardening (SEC-003, `TQ-026`; was cited as `TQ-025` before review round 2): `jwt.IncludeErrorDetails = env.IsDevelopment();` inside `.Configure<IOptions<AuthOptions>, IHostEnvironment>((jwt, auth, env) => { ... })`, the existing `Configure` of `JwtBearerOptions` with `IHostEnvironment` injected, not `builder.Environment` captured; a comment cites `TQ-026`. IT-3 expects false under `Testing` and true under `Development`. [Corrected 2026-11-28, pre-push gate QG-1 / RD-1: an earlier draft had the inverted form] | `src/Api/Program.cs`, `tests/Api.IntegrationTests/HostBehaviourTests.cs`, `tests/Api.IntegrationTests/ApiFactory.cs` (a container-free Development variant beside `BrokenDatabaseApiFactory`; added review round 3) | `backend`, `writing-integration-tests` | - | IT-3 |
| 10 | Docs: one `frontend/CLAUDE.md` Conventions row: never log or render an `HttpErrorResponse` (its `message` and `url` hold the query string, which can carry personal data, `BQ-010`); any future client telemetry or RUM strips the query string of API URLs, Resource Timing entries included (SEC-002). Also this spec's revision log and the `INDEX.md` row in the PR | `frontend/CLAUDE.md`, this file, `docs/slices/INDEX.md` | `updating-internal-docs` (documentation-curator) | 7, 9 | `framework_lint.py`, `check_chunks.py` |
| 11 | Manual browser check (`OD-036` mitigation; added review round 3): the producer runs the screen in a browser and records in the R3 PR description keyboard-only use, a 320 px width with no page-level horizontal scroll, and Enter-to-submit; the reviewer confirms it. [Narrowed 2026-11-28, pre-push gate QG-2: without a proxy (`TQ-023` option 3) a browser call to `/api/orders` is answered by the Angular dev server, so a browser reaches only the `failed` state (the 401 state is covered by CM-17 only); the check covers keyboard-only use of the filter form and of the `failed` state, a 320 px width with no page-level horizontal scroll on the form and the `failed` state, and Enter-to-submit from the text and date inputs. The table and paging at 320 px and keyboard paging are covered by component tests only (CM-21, CM-27, CM-30); their browser check is deferred to the Playwright rung with `page.route` mocks (`OD-036`)] | the R3 PR description | `evaluating-usability` | 10 | PR description |

Test setup rules (component spec): `provideHttpClient()`, `provideHttpClientTesting()`, `afterEach(() => http.verify())`; attach `fixture.nativeElement` to `document.body` (focus assertions need a connected element) and remove it in `afterEach`; `await fixture.whenStable()` after every action; query by role, label and text. jsdom implements neither implicit submission on Enter nor `validity.badInput`: CM-5 submits with the Search orders button and with `form.requestSubmit()`, and asserts that the inputs and a `type="submit"` button share the form (the precondition of implicit submission). CM-29 and CM-36 stub `Object.defineProperty(input, 'validity', { value: { badInput: true }, configurable: true })`. CM-34 reads `applied` through bracket access (`component['applied']()`, the TypeScript escape hatch for a protected member, with a comment). The real Enter key and `badInput` are deferred (`OD-036`).

Integration setup note: `ApiFactory` sets `DefaultChallengeScheme` to its test scheme, so a 401 in the integration tests is written by `TestAuthHandler`, not by the JWT bearer handler. [Updated 2026-11-28, review round 2: the earlier IT-4, a header assertion on the existing 401 test, is dropped because it could not fail. IT-3 is the SEC-003 proof. It asserts configuration, and it fails without the change because the `JwtBearerOptions` default of `IncludeErrorDetails` is true. IT-3 needs no container: it uses `BrokenDatabaseApiFactory`, or a `WebApplicationFactory<Program>` with the same connection settings (an unreachable host, so no container starts), in two variants, environment `Testing` and environment `Development`. Reading the options builds the host and opens no database connection]

### Test list (R3)

Parity (xUnit, `tests/Api.UnitTests/OrdersFrontendParityTests.cs`):

| Id | Test | Criteria |
|----|------|----------|
| PT-1 | `FrontendOrderStatuses_EqualOrderStatusesAll` | 11, 30, WA-4 |
| PT-2 | `FrontendFilterKeys_EqualOrderListFilterKeys` (`CustomerNameKey`, `StatusKey`, `CreatedFromKey`, `CreatedToKey`) | 17, 30 |
| PT-3 | [Added 2026-11-29, RD-2] `ParseQuotedArray_SingleQuotedTokens_ReturnsTheValuesInOrder` and `ParseQuotedArray_AnyTokenThatIsNotSingleQuoted_Fails` in `tests/Api.UnitTests/OrdersFrontendParityTests.cs` (the parser behind PT-1 and PT-2) | 30 |

Service (Vitest, `frontend/src/app/features/orders/orders-api.service.spec.ts`):

| Id | Test | Criteria |
|----|------|----------|
| SV-1 | sends only `page` for an unfiltered query (`urlWithParams` is `/api/orders?page=1`, no `pageSize`) | 10, 30, WA-5 |
| SV-2 | sends `customerName`, `status`, `createdFrom`, `createdTo` with exactly these names | 12, 30 |
| SV-3 | omits `''` and whitespace-only values | 12, 30 |
| SV-4 | percent-encodes `+`, `&`, `%`, `#` and spaces in a value: the Contract example, plus `a#b` giving `customerName=a%23b` | 8, 12 |
| SV-5 | uses `API_BASE_URL` (an absolute base `https://api.example.com/v1` gives `https://api.example.com/v1/orders`) | 30 |
| SV-6 | the request has `cache === 'no-store'` | 29 (SEC-001) |

Responses (Vitest, `frontend/src/app/features/orders/orders-response.spec.ts`):

| Id | Test | Criteria |
|----|------|----------|
| RS-1 | 400 with each filter key gives `fields` with that key's messages | 17 |
| RS-2 | 400 with `page`, `pageSize`, another key, no `errors` or a string body gives `request` | 18 |
| RS-3 | 400 with `customerName` and `page` gives `fields` with `otherMessages` | 17, 18 |
| RS-4 | 429 reads `Retry-After` `7`; absent, `0`, `-1`, `1.5`, an HTTP-date give `null` | 19 |
| RS-5 | 503 reads `Retry-After` the same way; `detail` is not returned | 20 |
| RS-6 | 401 gives `unauthenticated` with any body; 403 gives `forbidden` | 21, 22 |
| RS-7 | status 0, 404, 500 and a non-`HttpErrorResponse` (for example a `URIError`) give `failed` | 23 |
| RS-8 | non-string and empty message entries are ignored | 17, 18 |
| RS-9 | `isOrderPage` rejects `null`, a string, a missing field, `pageSize` 0, an item without `id`, an unparseable `createdAt`; accepts `+00:00` and `Z` forms [Updated 2026-11-30, VS-001 R2: also rejects an item whose `currency` is missing, `null` or a number (`BQ-017`)] | 23 |

Integration (xUnit; added 2026-11-28; IT-1 and IT-2 on real PostgreSQL, `TQ-025`; IT-3 without a container, `TQ-026`; IT-4 dropped in review round 2):

| Id | Test | File | Criteria |
|----|------|------|----------|
| IT-1 | `List_Ok_HasCacheControlNoStore` | `tests/Api.IntegrationTests/OrdersEndpointsTests.cs` | 29 (SEC-001) |
| IT-2 | `List_InvalidFilter_HasCacheControlNoStore` (a 400) | `tests/Api.IntegrationTests/OrdersEndpointsTests.cs` | 29 (SEC-001) |
| IT-3 | `JwtBearerOptions_OutsideDevelopment_ExcludeErrorDetails` (environment `Testing`: `IncludeErrorDetails` is false) and `JwtBearerOptions_InDevelopment_IncludeErrorDetails` (environment `Development`: true), read from `IOptionsMonitor<JwtBearerOptions>.Get(JwtBearerDefaults.AuthenticationScheme)` on a container-free factory (`BrokenDatabaseApiFactory`, or a `WebApplicationFactory<Program>` with its connection settings, one variant per environment). A configuration assertion that fails without the change (the default is true) | `tests/Api.IntegrationTests/HostBehaviourTests.cs` | SEC-003, `TQ-026` |
| IT-5 | `Create_Created_HasCacheControlNoStore` (a 201; added 2026-11-29 in the test stage; IT-4 stays retired) | `tests/Api.IntegrationTests/OrdersEndpointsTests.cs` | SEC-001, `TQ-025` |
| IT-6 | `GetById_Unknown_ReturnsNotFoundWithCacheControlNoStore` (a 404; added 2026-11-29 in the test stage) | `tests/Api.IntegrationTests/OrdersEndpointsTests.cs` | SEC-001, `TQ-025` |

Component (Vitest, `frontend/src/app/features/orders/orders.component.spec.ts`):

| Id | Test | Criteria |
|----|------|----------|
| CM-1 | sends one request for page 1 without filters or `pageSize` on load and shows `Loading orders...` in the status line | 10, 14 |
| CM-2 | renders a row per order in the order the API returns them (fixture not sorted by date) | 10 |
| CM-3 | offers exactly the three labelled filters; status options `All statuses`, `Draft` ... `Closed` with lowercase values; no amount, sort or `cancelled` control | 11, 31, UX-12 |
| CM-4 | typing or changing a control sends nothing | 12, WA-1 |
| CM-5 | Search orders and `form.requestSubmit()` from the name input each send one request with `page=1` and only the non-blank values | 3, 12, UX-1, P-1 |
| CM-6 | shows customer, `1,250.00`, `Paid` and `<time datetime>` `2026-11-28 23:30` for `+00:00` (six fraction digits) and `Z` forms; header `Created (UTC)`; labels `Created from (UTC date)`, `Created to (UTC date)` [Updated 2026-11-30, VS-001 R2: the total cell is now the currency, a no-break space and the same two-decimal amount, `EUR 1,250.00` (`BQ-017`, VS-001 criterion 32)] | 13, UX-12, P-3 |
| CM-7 | renders `<img src=x onerror=alert(1)>` in a customer name and in a 400 message as text (no `img` element) | 13, 17 |
| CM-8 | status line `1,234 orders. Page 1 of 62.`, the filtered and singular variants | 13, 25, 31 |
| CM-9 | keeps rows with `aria-busy="true"` while a second request runs; the first `TestRequest` is cancelled; only the second answer is shown | 14 |
| CM-10 | renders `No orders yet.` when the API returns no orders without a filter | 15 |
| CM-11 | filtered empty state: `No orders match these filters.`, hint, Clear filters; not `No orders yet.` | 16 |
| CM-12 | `it.each` over the four filter keys: message next to the field, `aria-invalid="true"`, `aria-describedby` includes the error id, focus on the first invalid field, typed values kept, rows, count and paging hidden, summary in the alert | 17, UX-3, WA-13 |
| CM-13 | alert-level 400: `page must be at most 1000.` in the alert, rows and `Page 2 of 5` stay; no `errors` gives `Orders could not be loaded.`; no Try again | 18, UXA-4 |
| CM-14 | mixed 400: field message plus the `page` message after the summary | 17, 18 |
| CM-15 | 429 with `Retry-After` `7` (`Wait 7 seconds`), `1` (`Wait 1 second`) and none (`Wait a moment`); Try again present; no further request (`verify`); filters kept | 19, UX-2, WA-7 |
| CM-16 | 503 with and without `Retry-After` (texts as in S2b); Try again present, no further request, filters kept (as CM-15); the body `detail` text is not shown | 20 |
| CM-17 | 401: `You are not signed in, so orders cannot be shown.`, no rows, no action, no further request | 21 |
| CM-18 | 403: `You do not have permission to see orders.`, no rows, no action | 22 |
| CM-19 | 500 with a text body, a network error (`error(new ProgressEvent('error'))`) and a 200 with an HTML string each show `Orders could not be loaded.` and Try again, never the server text; `console.error` not called | 23 |
| CM-20 | after a 429 on newly submitted filters, Try again sends the same query once, shows the loading status and focuses Results | 24, UX-4 |
| CM-21 | paging shows `Page 2 of 5`; Previous `aria-disabled` on page 1; on the last page Next has `aria-disabled="true"`, keeps focus and activating it sends nothing; Previous and Next send page minus and plus 1 | 25, UX-5, P-2 |
| CM-22 | Next after an unsubmitted edit sends the filters of the page shown, not the edit | 25, WA-12 |
| CM-23 | page past the end: `There are no orders on this page.`, Go to page 1 sends page 1 with the shown filters, focus on Results | 26, UX-4 |
| CM-24 | a submit from page 3 sends `page=1` and the submitted filters | 27 |
| CM-25 | Clear filters is hidden with no filter, shown when one is typed or applied; it blanks every control and sends one request with only `page=1`; focus on Customer name | 28, UX-4 |
| CM-26 | after a name search: `location.href` and `document.cookie` unchanged; `Storage.prototype.setItem`, `history.pushState`, `history.replaceState` and every `console` method not called; `localStorage` and `sessionStorage` empty; the name input has `autocomplete="off"` and `spellcheck="false"` | 29, UX-8 |
| CM-27 | the `role="status"` and `role="alert"` containers exist from first render and in every state; form `role="search"` named `Filter orders`; caption `Orders, newest first`; `th scope="col"`; table region named by the caption and focusable; Results `h2` has `tabindex="-1"`; all actions are `button` elements | 31, UX-6 |
| CM-28 | `Your changes are not applied yet. Search to apply them.` shows after an edit and not after a submit | UX-7, UXA-10 |
| CM-29 | a date input with `badInput` stops the search: no request, `Enter a full date, or clear the field.` linked by `aria-describedby`, summary in the alert, focus on that field | 12 (P-5), UX-13, `BQ-013` |
| CM-30 | Next focused, the answer is a 429: focus moves to the Results heading, not `body` | UX-4 |
| CM-31 | after a field-level 400 with a typed edit, the not-applied hint is absent and stays absent after a further edit; after the next successful submit, a new edit shows it again while typed differs from applied (DR-1; amended 2026-11-28, local AI review round 1, to match UXA-5) | UX-7, P-4 |
| CM-32 | with page 1 of filter A shown, submit filter B and, while it loads, activate Next: the B request is cancelled, the request is A at page 2, and A page 2 is shown (DR-2) | 14, 25 |
| CM-33 | with A page 1 shown, Next answers 429; Try again sends A at page 2 (DR-3) | 24, 25 |
| CM-34 | with A shown, submit B and answer a field-level 400: `component['applied']()` equals A's query; clearing the typed edit hides Clear filters when A has no filter (DR-3) [Updated 2026-11-29, QG-1a: A is now filtered (`customerName` `A`); the test asserts `applied` equals A's query and that Clear filters stays after the typed name is cleared] | 17, 27 |
| CM-35 | a customer name with a lone surrogate (`'\uD800'`): `Orders could not be loaded.` is shown, no request reaches `HttpTestingController`; a second search with a valid name sends one request and shows its rows (DR-4) | 23 |
| CM-36 | a date input with `badInput` while a request is in flight: that `TestRequest` is cancelled, `Loading orders...` is gone, no new request, the incomplete-date error shows (DR-10) | 12 (P-5), 14, UX-13 |
| CM-37 | [Added 2026-11-29, QG-1b] A shown, submit B, alert-level 400: the not-applied hint and A's rows stay visible, `applied` is A | 18, WA-13 |
| CM-38 | [Added 2026-11-29, QG-1c] Next focused, past-end empty page: focus on the Results heading | 26, UX-4 |
| CM-39 | [Added 2026-11-29, SEC INFO-2] name search answered 400 fields, 400 request, 429, 500 and status 0: no console method, storage, history or cookie write | 29 |

Coverage per criterion (DR-5; `OD-036` is the accepted risk for the missing e2e suite, expiring 2027-05-28):

| Criterion | Tests | Coverage |
|-----------|-------|----------|
| 3 | I3 (R1 integration), CM-5 | covered |
| 8 | I9 (R1 integration), SV-4 | covered |
| 10 | SV-1, CM-1, CM-2 | covered |
| 11 | PT-1, CM-3 | covered |
| 12 | SV-2, SV-3, CM-4, CM-5, CM-29, CM-36; plan step 11 (Enter-to-submit, manual) | partly covered: real-browser `badInput` is deferred: `OD-036` (Playwright rung with `page.route` mocks). [Updated 2026-11-28, QG-2: the real Enter key is checked by hand in plan step 11] |
| 13 | CM-6, CM-7, CM-8 | covered |
| 14 | CM-1, CM-9, CM-32, CM-36 | covered |
| 15 | CM-10 | covered |
| 16 | CM-11 | covered |
| 17 | PT-2, RS-1, RS-3, RS-8, CM-7, CM-12, CM-14, CM-34 | covered |
| 18 | RS-2, RS-3, RS-8, CM-13, CM-14, CM-37 (WA-13, added 2026-11-29) | covered |
| 19 | RS-4, CM-15 | covered |
| 20 | RS-5, CM-16 | covered |
| 21 | RS-6, CM-17 | covered |
| 22 | RS-6, CM-18 | covered |
| 23 | RS-7, RS-9, CM-19, CM-35 | covered |
| 24 | CM-20, CM-33 | covered |
| 25 | CM-8, CM-21, CM-22, CM-32, CM-33 | covered |
| 26 | CM-23 | covered |
| 27 | CM-24, CM-34 | covered |
| 28 | CM-25 | covered |
| 29 | SV-6, CM-26, CM-39 (added 2026-11-29), IT-1, IT-2, IT-5, IT-6 (IT-5 and IT-6 added 2026-11-29) | covered; plus review (no other client sink) |
| 30 | PT-1, PT-2, SV-1 to SV-5 | covered |
| 31 | CM-3, CM-8, CM-21, CM-27, CM-30; plan step 11 (keyboard-only use of the form and the `failed` state, manual; the 401 state by CM-17 only) | partly covered. [Updated 2026-11-28, QG-2: keyboard-only use of the filter form and of the `failed` state (including Try again; the 401 state is reachable only in CM-17) is checked by hand in plan step 11; keyboard paging is covered by component tests only, and its browser check is deferred to the Playwright rung with `page.route` mocks (`OD-036`)] |
| UX-1 | CM-5 | covered |
| UX-2 | CM-10 to CM-19, CM-23, CM-29 | covered |
| UX-3 | CM-12 | covered |
| UX-4 | CM-20, CM-23, CM-25, CM-30, CM-38 (added 2026-11-29) | covered |
| UX-5 | CM-21 | covered |
| UX-6 | CM-27 | covered |
| UX-7 | CM-28, CM-31 | covered |
| UX-8 | CM-26 | covered (the attribute); the real-browser `autocomplete` behaviour is deferred: `OD-036` |
| UX-9 | CM-27 (table region focusable and named); plan step 11 (320 px on the form and the `failed` state, manual) | partly covered. [Updated 2026-11-28, QG-2 and RD-2: the table and paging at 320 px are deferred to a Playwright rung with `page.route` mocks (`OD-036`); the authenticated journey waits for the token source (`TQ-024`)] |
| UX-10 | - | deferred: `OD-036` (no e2e suite yet; Playwright rung to follow) |
| UX-11 | - | review (contrast of the tokens) |
| UX-12 | CM-3, CM-6 | covered |
| UX-13 | CM-29, CM-36 | covered in jsdom; real-browser `badInput` deferred: `OD-036` |
| SEC-003 / `TQ-026` (added 2026-11-28, review round 2) | IT-3 | covered: asserts configuration (`IncludeErrorDetails` false outside Development, true in Development); fails without the change because the default is true |

Criterion 3 (AND) is the server's; CM-5 shows that the screen sends all filters and filters nothing itself.

### Security notes (R3, security-engineer: applies)

| Topic | Design position | For the reviewer to confirm |
|-------|-----------------|-----------------------------|
| Name outside the API call (`BQ-010`) | No router; the form has no `action` or `method` and `ngSubmit` prevents the default; no `localStorage`, `sessionStorage` or cookie access; `autocomplete="off"`; the name lives only in the form and the `applied`/`shown` signals | CM-26; no storage or history API anywhere in `features/orders` |
| Browser HTTP cache (SEC-001, `TQ-025`) | The list request is sent with `cache: 'no-store'`, and the API answers `Cache-Control: no-store` on the results the `/api/orders` endpoints return (200, 201, 400 validation problems, 404), so neither a page of orders nor its URL is kept by the browser cache. Responses produced outside the filter chain may lack the header and carry no order data: a binding failure raised before the filters run (for example a `BadHttpRequestException`), and the 401, 429 and 503 (plan step 8). Before R3 the API set no cache header (no `Cache-Control`, `ResponseCache` or `OutputCache` under `src/Api`) | SV-6, IT-1, IT-2 |
| Logs | Nothing in the app writes to the console or a log. An `HttpErrorResponse` holds the request URL with the name in `url` and `message`: never logged, never rendered. Every request ends as an outcome inside `switchMap`: an HTTP error through `catchError`, and a synchronous throw while the request is built (for example the `URIError` of a lone surrogate) through `defer` and the same `catchError`. Angular's default `ErrorHandler`, which writes to the console, never sees one | CM-19, CM-26, CM-35; no `console.*` call in the feature |
| Escaping | Customer names and server messages through interpolation only; no `innerHTML`, no `bypassSecurityTrust*`; `datetime` through `[attr.datetime]` | CM-7 |
| Server text | Only `errors` messages are shown (fixed server text that never echoes input, criterion 5); `title`, `detail` and exception text never | CM-13, CM-16 |
| 401 and 403 | Each is an error state with no data, no automatic retry, no redirect; the token handling of `auth.interceptor.ts` is unchanged. Outside Development the JWT bearer challenge carries no `error_description` (SEC-003, `TQ-026`) | CM-17, CM-18, IT-3 (a configuration assertion) |
| API request URL (SEC-002) | The name stays in the API query string, as decided (`BQ-010`, `OD-012`). Accepted residual, `BQ-010` and `OD-037` (residual accepted by the privacy owner, 2026-11-28, under the delegation): the browser's network panel, its own network logging and the Resource Timing entries (`performance.getEntriesByType('resource')`) hold the URL; "the console" of criterion 29 is output written by the app. Server and proxy logs are the `OD-027` deployment follow-up. The app has no client telemetry; the `frontend/CLAUDE.md` row (plan step 10) requires any future telemetry or RUM to strip the query string of API URLs, Resource Timing entries included | the `frontend/CLAUDE.md` row |

### Risks and questions (R3)

| Id | Type | Decider | Blocks R3? | Topic |
|----|------|---------|------------|-------|
| `TQ-017` | TQ | tech-lead | no | A minimum `customerName` length would arrive as a 400 keyed `customerName` and show next to the field with no client change (WA-6) |
| `TQ-023` | TQ (answered) | tech-lead | no | `Retry-After` unreadable cross-origin until same-origin serving; the screen shows "Wait a moment" |
| risk | - | - | no | jsdom cannot produce the Enter key or `badInput`; structural and stubbed tests, real-browser checks deferred (Test setup rules) |
| resolved | - | - | no | Files outside `frontend/` and docs (the parity test, the `TQ-025` and `TQ-026` hardening): resolved 2026-11-28, `OD-035` is clarified to cover the test-only parity check and both hardening changes (its History) |
| `TQ-025` | TQ (answered) | tech-lead | no | `Cache-Control: no-store` on the `/api/orders` group, in R3 (option 1). [Updated 2026-11-28, review round 2: the JWT error details are `TQ-026`] |
| `TQ-026` | TQ (answered) | tech-lead | no | `JwtBearerOptions.IncludeErrorDetails` false outside Development, in R3 (plan step 9) |
| `OD-036` | OD (accepted risk, expires 2027-05-28) | tech-lead | no | No e2e suite yet: the real Enter key, real-browser `badInput`, the keyboard-only journey, UX-9 and UX-10 are deferred to a Playwright rung |
| `OD-037` | OD (accepted risk, expires 2027-05-28) | privacy-owner | no | The customer name is visible in the browser's network panel, network logging and Resource Timing (the GET kept by `BQ-010`); re-decide when client telemetry is added. [Added 2026-11-28, local AI review round 3] |
| risk | - | - | no | The integration factory replaces the JWT challenge with its test scheme, so no integration test sees a real JWT 401. IT-3 asserts the configured option on a container-free factory (`Testing` and `Development` variants), which fails without the change; the JWT challenge itself is not exercised end to end. [Updated 2026-11-28, review round 2: IT-4 dropped] |
| risk | - | - | no | A half-typed date has the value `''`, so it neither shows Clear filters nor the not-applied hint until submit, where the `badInput` check catches it (Low) |
| deviation | - | - | no | No app-wide error interceptor (Decision summary); revisit at the second feature |

No new BQ or TQ: each choice above is conventional and changes no behaviour in the criteria. [Updated 2026-11-28: the review round adds `TQ-025` (answered) and `OD-036` (accepted risk), both recorded by `documentation-curator`, and clarifications P-4 and P-5] [Updated 2026-11-28, review round 2: and `TQ-026` (answered)]

### Probe requests (R3)

| # | Command (the session runs it; nothing is left in the repository) | Expected | Settles |
|---|------------------------------------------------------------------|----------|---------|
| 1 | A .NET 10 file-based program in the session scratchpad: `Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new DateTimeOffset(2026, 11, 28, 23, 30, 0, TimeSpan.Zero).AddTicks(1234560), System.Text.Json.JsonSerializerOptions.Web));` run with `dotnet run <file>.cs` | `"2026-11-28T23:30:00.123456+00:00"` | the `createdAt` fixture form of CM-6 and RS-9; the design accepts `Z` and `+00:00` either way |
| 2 | API running locally without a token: `curl -i http://localhost:<port>/api/orders` | `401`, `WWW-Authenticate: Bearer`, empty body | confirmation only; the classification uses the status, not the body |

## S4 Dependencies (R3)

| Depends on | Type (hard/soft) | Status | Conflict with open PR? |
|------------|------------------|--------|------------------------|
| VS-001 | hard | `In progress` in `INDEX.md`; waived for R3 by `OD-035` (`BQ-011` answered; `OD-006` is R1, `OD-008` is R2 and VS-005) | open PRs not inspected (the analyst has no shell or `gh`); local branches: `main` and this one only; probe requested |
| VS-004 R1, R2 (backend) | hard (R3 consumes them) | merged: R1 in #5 (merge commit `9429e4d`), R2 in #9 (merge commit `51bffe5`) [Updated 2026-11-28, DR-7: the merge commits were confirmed by the session, so the earlier "not verified in the repository" note is withdrawn] | none known |
| VS-005 | hard for R2 only | merged in #9 (merge commit `51bffe5`; `INDEX.md` status still `In progress`; whether it is `Done` is for the owner and `documentation-curator`) | none known |

## S5 Decisions and blockers (R3)

| Record | Type | Decider | Blocks which rung | Resolved? |
|--------|------|---------|-------------------|-----------|
| OD-034 | OD | product-owner | R3 scope | yes (2026-11-28) |
| BQ-011 | BQ | product-owner | R3 pickup gate (it blocked the first code PR, not `Ready for R3`) | yes (2026-11-28): answered, option 1; the waiver is `OD-035` |
| BQ-010 | BQ | privacy-owner | none for design and build; had to be answered before the R3 merge | yes (2026-11-28): answered, option 1; GET as built, name in memory only (criterion 29) |
| BQ-012 | BQ | product-owner | none | yes (2026-11-28): answered, option 1; UTC, labelled (criterion 13) |
| TQ-023 | TQ | tech-lead | none (R3 works without `Retry-After`) | yes (2026-11-28): answered; end state option 1, R3 builds under option 3 |
| TQ-024 | TQ | tech-lead | none (R3 has no sign-in flow) | yes (2026-11-28): answered, option 1; a 401 has its own state (criterion 21) |
| BQ-013 | BQ | product-owner | none (WA-3 stood until answered) | yes (2026-11-28): answered, option 1; incomplete date stops the search (UX-13) |
| BQ-014 | BQ | product-owner | none | yes (2026-11-28): answered, option 1; server text shown as is in R3 (criteria 17, 18) |
| BQ-015 | BQ | product-owner | none (the S2b assumption was option 1) | yes (2026-11-28): answered, option 1; internal staff, several times a day, mostly desktop, usable at 320 px |
| TQ-017 | TQ | tech-lead | none (existing; the screen shows server messages, WA-6) | no |
| TQ-025 | TQ | tech-lead | none (added 2026-11-28 by the R3 review round: `Cache-Control: no-store` and JWT error details) | yes (2026-11-28): answered, option 1; in R3 (plan steps 8 and 9) [Updated 2026-11-28, review round 2: the JWT error details are cited from `TQ-026`; `TQ-025` covers step 8] |
| TQ-026 | TQ | tech-lead | none (added 2026-11-28, review round 2: JWT error details outside Development) | yes (2026-11-28): answered; in R3 (plan step 9) |
| OD-036 | OD (accepted risk, expires 2027-05-28) | tech-lead | none (added 2026-11-28: no e2e suite yet; the Playwright coverage follows in its own rung) | decided |
| OD-037 | OD (accepted risk, expires 2027-05-28) | privacy-owner | none (added 2026-11-28, local AI review round 1: the customer name in client-side views of the request URL, from the `BQ-010` addendum) | decided |

Result for R3: S1-S5 done (S2b included; S3 on 2026-11-28, "S3 Design (R3)"). No readiness blocker is open (`TQ-017` is open and non-blocking), so R3 is `Ready for R3`. The S2b UX pass was approved by the owner under the in-session delegation of 2026-11-28; the owner approved the mockup the same way, and the mockup file is not in the repository. The slice status in `INDEX.md` stays `In progress` (R1 and R2 are merged).

Pickup condition (updated 2026-11-28): the hard dependency VS-001 is below `Done`, and the exception for R3 is `OD-035` (answering `BQ-011`), which names slice VS-004 and rung R3. With it the first R3 code PR may start once R3 is `Ready for R3`. The exception does not move VS-001 to `Done`. [Note 2026-12-15: VS-001 is `Done` in `INDEX.md` since 2026-12-15, so this hard dependency is no longer below `Done`; the text of this paragraph is the state of 2026-11-28.] The merge condition on `BQ-010` is met by its answer. The deployment-side redaction of `OD-012` and `OD-027` stays a follow-up for the chosen deployment target.

## Priority inputs (R3)

Unchanged for the slice (5.00 in `INDEX.md`). The Effort score of 2 was set for one backend rung; whether R3 changes it is for the solution-architect after S3, and it is not changed here.

[Updated 2026-11-28, DR-8, solution-architect after S3: R3 is about the size of R1 and R2 together, so the slice Effort becomes 3 and the priority (2*3 + 2*2 + 0) / 3 = 3.33 (Value 3, Urgency 2, Unblocks 0 unchanged). The `INDEX.md` row is updated by its owner in the same review round; the slice is `In progress`, so the pickup order does not change]

## Pickup delta log (R3)

| Date | Compared with | Result (unchanged / deltas) |
|------|---------------|-----------------------------|
| 2026-11-28 | `main` `7aec2f7` (R3 first analysis) | n/a, first R3 analysis. Re-read: `BC-001`, `OD-002`, `OD-005`, `OD-010`, `OD-011`, `OD-012`, `OD-013`, `OD-021`; code of the endpoint, service, DTOs, options and the existing frontend files read at this commit. No delta against the R2 analysis except `OD-034` (scope) and the merged R1 and R2 |
| 2026-11-28 | the same analysis, after the owner's in-session delegation (2026-11-28) | Deltas: `BQ-010` (`OD-012` condition met, `OD-027` related), `BQ-011` (waiver `OD-035`), `BQ-012`, `TQ-023` and `TQ-024` answered with their recommended options (TQ-023: end state option 1, R3 builds under option 3); S5 rows resolved; WA-8 and the name part of WA-2 and the UTC part of WA-11 are decided facts; pickup condition `OD-035` added. Unchanged: S2b and S3 pending, the criteria 10-31, the backend contract facts, `TQ-017` open. Re-read: `BQ-010`, `BQ-011`, `BQ-012`, `TQ-023`, `TQ-024`, `OD-012`, `OD-027`, `OD-035` |
| 2026-11-28 | the same analysis, after the S2b UX pass (owner delegation, 2026-11-28) | Deltas: S2b done and approved (the mockup was approved the same way; the file is not in the repository); `BQ-013`, `BQ-014`, `BQ-015` answered (option 1 each); criteria 12, 13 and 25 clarified (P-1, P-2, P-3); WA-3 refined by `BQ-013` (the incomplete-date stop is the one client rule beyond WA-3); UX-1 to UX-13 and UXA-1 to UXA-10 added. Unchanged: S3 pending, criteria 10-31 otherwise, the backend contract facts, `OD-035` pickup condition, `TQ-017` open. Re-read: `BQ-013`, `BQ-014`, `BQ-015`, `OD-005`, `OD-011`, `OD-019` |
| 2026-11-28 | `HEAD` `7aec2f7` (branch ref file read; the R3 S3 design) | Unchanged against the baseline: the branch ref is still `7aec2f7`; the working tree differs only by the uncommitted R3 docs and records. `git log` and open PRs not checked (no shell; listed for the session). Deltas from S3: R3 is `Ready for R3`; no criterion changed. Re-read: `BC-001`, `BC-005`, `OD-005`, `OD-010`, `OD-012`, `OD-013`, `OD-018`, `OD-019`, `OD-021`, `OD-029`, `OD-030`, `OD-034`, `OD-035`, `BQ-010` to `BQ-015`, `TQ-017`, `TQ-023`, `TQ-024`; code `Dtos.cs`, `OrdersEndpoints.cs`, `OrdersRateLimit.cs`, `Order.cs` and `frontend/src/app/**` at this commit |
| 2026-11-28 | the R3 S3 design, after review round 1 (doc review DR-1 to DR-10, security review SEC-001 to SEC-003; owner delegation) | Deltas: clarifications P-4 (UX-7, state matrix) and P-5 (criterion 12); criteria 25, 27 and 29 clarified, WA-12 clarified; two backend hardening steps added to R3 (`TQ-025`); the e2e deferral cites `OD-036`; the R1 and R2 merge commits `9429e4d` and `51bffe5` cited in S4; Effort 3 applied in "Priority inputs (R3)". Unchanged: R3 is `Ready for R3`, `OD-035` pickup condition, `TQ-017` open. Read in this pass: `src/Api/Program.cs`, `tests/Api.IntegrationTests/ApiFactory.cs`, `OrdersEndpointsTests.cs`, the installed `@angular/common` 22.3.0 (`HttpRequest`, `FetchBackend`, `provideHttpClient`). `TQ-025` and `OD-036` were not yet present in `questions/records` and were not read |
| 2026-11-28 | the R3 S3 design, after review round 2 (R2-2 to R2-5, step 8 scope; owner delegation) | The records the previous row could not read were read in review round 2 and match the spec: `TQ-025` (answered, option 1, cache header; its answer also names the JWT setting, which the spec now cites from `TQ-026`), `OD-036` (accepted risk, tech lead, expires 2027-05-28; also defers the real-browser `autocomplete` behaviour, now in the UX-8 coverage row), `OD-035` (History, 2026-11-28: covers the parity test and both hardening changes). `TQ-026` is written by `documentation-curator` in this round and is cited, not read here. Deltas: IT-4 dropped, IT-3 on a container-free factory, a "SEC-003 / `TQ-026`" coverage row, UXA-10 amended, criterion 29 and the Security notes cite the `BQ-010` residual acceptance, step 8 scope stated. Unchanged: R3 is `Ready for R3`, `TQ-017` open |
