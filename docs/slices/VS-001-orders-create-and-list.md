# VS-001: Orders: create and list (example)

Status: see [`INDEX.md`](INDEX.md) (not copied here). Owner: `product-owner`. EXAMPLE DATA (invented "Acme Orders" domain).

## Goal

A user can create an order (customer name, total amount, currency) and see it in the order list.

## Grounding

| Claim | Source (chunk id or record id) |
|-------|--------------------------------|
| A new order starts as `draft` | `OD-007` (built by `VS-005`); `BC-001` defines the state but names no initial one |
| State changes are recorded with a timestamp and the acting user | `BC-001`; the creator on create `BQ-018` |
| Amounts have two decimals and carry a currency code; one currency per order | `BC-005`, `OD-001`, `BQ-017` |
| The create-order screen is part of this slice | `BQ-016` |
| Total is entered by the caller; no order lines | `BQ-019`, `OD-039` |
| Amount bounds; name length; allowed name characters | `BQ-020`; `BQ-028`; `BQ-022`, `OD-020` |
| Any authenticated caller may see orders; creating also needs a token with a usable subject claim | `OD-011`; `BQ-021`, `OD-040`, narrowed by `BQ-018`; a NUL in the id is unusable `TQ-035` |
| `orders` is the policy seam for all orders endpoints; from R2 `orders-create` is where create-only rights attach | `OD-011`, `BQ-021` (History) |
| The customer name is personal data; its client handling | `OD-012`, `BQ-010`, `BQ-023` |
| When a create refreshes the list while a filter error shows: the alert clears (an exception to `VS-004` UXA-5 for that refresh only), and the "not applied yet" hint also shows for an incomplete date that a date input holds at that moment (scope and ends in the state matrix note) | `BQ-030` |

Gaps: every question found by the S1 analysis is answered (`BQ-016` to `BQ-023`, `TQ-027` to `TQ-032`), as are those of the S2b pass (`BQ-024` to `BQ-026`), the `BC-005` chunk follow-up (`BQ-027`) and the name length (`BQ-028`); the R4 review added the list refresh while a filter error shows (`BQ-030`, answered 2026-12-15). Four questions are open and non-blocking: retention of `created_by` (`BQ-029`); whether Immutable Rule 4 applies to test projects (`TQ-036`, raised 2026-12-01 in the R3 review); and, raised by the security review of R3 on 2026-12-15, whether the rate-limit partition treats a blank `NameIdentifier` as absent (`TQ-049`) and whether per-process rate limits are acceptable with several instances (`TQ-050`). The S3 design recorded what the R2 migration does with existing rows: it aborts (`TQ-033`). A defect in the built concurrency limiter is recorded as `TQ-034`, fixed in R3. R2 recorded that a subject id containing U+0000 is unusable for create (`TQ-035`).

## Rungs ladder

This slice defines its own ladder (guide, section 2); the `INDEX.md` Rung column and PR titles use it. R1 is the baseline already on `main`; R2 is currency and creator; R3 is create hardening and observability; R4 is the Angular create form. A close-out PR then sets `Done`. The table is under [Rungs](#rungs).

## Acceptance criteria

Test types: unit, integration (real PostgreSQL), component (Vitest, includes Angular service specs). No criterion needs a browser (`TQ-032`). A test title names a test on `main` at the close-out of 2026-12-15 (not at `8ca36e9`); "new in R3" means the behaviour is built and R3 adds the test. From R2 every create request in these criteria carries a valid `currency`, so the existing create tests are amended in R2.

### R1: baseline (built)

Search, filters and the list screen are specified in [VS-004](VS-004-order-search-and-filters.md) and are not restated.

| # | Given / when / then | Test |
|---|---------------------|------|
| 1 | Given an authenticated caller and a valid body, when `POST /api/orders` is called, then 201 and the order can be read by its id (as built at `8ca36e9`) | integration: `Create_ValidRequest_ReturnsCreatedAndIsReadable` |
| 2 | Given a create, then the 201 has `Location: /api/orders/{id}` (as built at `8ca36e9`) | integration: `Create_Created_HasLocationOfTheNewOrder` |
| 3 | Given a create, then the 201 body equals what `GET /api/orders/{id}` returns (as built per the baseline audit; `createdAt` text equal, P-2) | integration: `Create_TwoDecimalPlaces_ResponseEqualsStoredValue` (total only); `Create_ResponseBody_EqualsGetById_IncludingTheCreatedAtText` (all fields, `createdAt` text included; new in R3) |
| 4 | Given a create, then the status is `draft` (`OD-007`) | integration: `Create_ValidRequest_ReturnsCreatedAndIsReadable` |
| 5 | Given a create, then `createdAt` and `updatedAt` come from the injected `TimeProvider` and are equal (as built at `8ca36e9`) | integration: `Create_Timestamps_ComeFromTheClockAndAreEqual` |
| 6 | Given a body that also sends `id`, `status` or `createdAt`, then they are ignored (as built at `8ca36e9`) | integration: `Create_BodyWithIdStatusAndCreatedAt_IgnoresThem` |
| 7 | Given a name with surrounding whitespace, then it is stored trimmed (as built at `8ca36e9`) | integration: `Create_NameWithSurroundingWhitespace_IsStoredTrimmed` |
| 8 | Given a name of 200 characters, then it is accepted (`BQ-028`) | integration: `Create_NameOf200CharactersAfterTrimming_IsAcceptedAndStoredTrimmed` (padding 0 and 5) |
| 9 | Given a name of 201 characters, then 400 (`BQ-028`) | integration: `Create_CustomerNameOf201Characters_ReturnsValidationProblem` (asserts the status and the `customerName` key); also `Create_NameOver200CharactersAfterTrimming_ReturnsValidationProblemKeyedCustomerName` (padding 0 and 5) |
| 10 | Given an empty or whitespace-only name, then 400 keyed `customerName` (as built at `8ca36e9`) | integration: `Create_InvalidRequest_ErrorKeysAreExactlyTheCamelCaseMemberNames` (empty); whitespace-only: `Create_NameMissingNullOrWhitespaceOnly_ReturnsValidationProblemKeyedCustomerName` |
| 11 | Given a missing or `null` name, then 400 keyed `customerName` (as built per the baseline audit; confirmed by P-3) | integration: `Create_NameMissingNullOrWhitespaceOnly_ReturnsValidationProblemKeyedCustomerName` (new in R3) |
| 12 | Given a name containing NUL, then 400 keyed `customerName` (`OD-020`); other control and bidirectional characters are accepted (`BQ-022`) | integration: `Create_CustomerNameWithNul_ReturnsValidationProblemKeyedCustomerName`; unit: `NoNulCharacter_RejectsOnlyU0000` (its cases include a control character and a bidirectional one, U+202E) |
| 13 | Given a total with more than two decimals, then 400 keyed `totalAmount` (`BC-005`, `BQ-020`) | integration: `Create_MoreThanTwoDecimalPlaces_ReturnsValidationProblem` |
| 14 | Given a total of 0.01 or 1000000000, then accepted; negative, 0 or 1000000000.01, then 400 (`BQ-020`) | integration: `Create_InvalidAmount_ReturnsValidationProblem` (0, status only); the bounds with the key `totalAmount`: `Create_AmountAtABound_IsAccepted` (0.01, 1000000000) and `Create_AmountOutsideTheBounds_ReturnsValidationProblemKeyedTotalAmount` (-0.01, -10, 0, 1000000000.01) |
| 15 | Given several invalid fields, then one 400 whose keys are the camelCase field names (`OD-019`) | integration: `Create_InvalidRequest_ErrorKeysAreExactlyTheCamelCaseMemberNames` |
| 16 | Given invalid JSON in the Development environment, then 400 problem details without exception text (`OD-016`) | integration: `Post_InvalidJsonBody_InDevelopment_Returns400ProblemDetailsWithoutExceptionText` |
| 17 | Given no credentials, when create, get or list is called, then 401 (`OD-011`) | integration: `Create_WithoutCredentials_ReturnsUnauthorized`, `GetById_WithoutCredentials_ReturnsUnauthorized`, `List_WithoutCredentials_ReturnsUnauthorized` |
| 18 | Given the orders endpoints, then each carries the `orders` policy, which requires an authenticated user (`OD-011`, `BQ-021`); from R2 `POST` also carries `orders-create` (`BQ-018`) | integration: `OrdersEndpoints_AllCarryTheNamedOrdersPolicy`, `OrdersPolicy_IsRegisteredAndRequiresAnAuthenticatedUser`, `EveryMappedEndpoint_InDevelopment_OutsideTheAnonymousAllowList_RequiresAuthorization`, `OrdersEndpoints_OnlyCreateCarriesTheOrdersCreatePolicy` (new, R2) |
| 19 | Given an unknown order id, then 404 (as built at `8ca36e9`) | integration: `GetById_Unknown_ReturnsNotFoundWithCacheControlNoStore` |
| 20 | Given an id that is not a GUID, then 404 (as built at `8ca36e9`) | integration: `GetById_NotAGuid_ReturnsNotFound` |
| 21 | Given a response produced inside the orders group's filter chain (200, 201, a handler's 400, 404), then it has `Cache-Control: no-store` (`TQ-025`); 401, 403, 413, 429, 503 and a 400 from a binding failure raised before the filters are produced outside it and carry no order data | integration: `Create_Created_HasCacheControlNoStore`, `List_Ok_HasCacheControlNoStore`, `List_InvalidFilter_HasCacheControlNoStore`, `GetById_Unknown_ReturnsNotFoundWithCacheControlNoStore`, `GetById_Existing_HasCacheControlNoStore` (a 200 get), `Create_ValidationProblem_HasCacheControlNoStore` (a create 400) |
| 22 | Given a created order, when listed, then it appears (as built at `8ca36e9`) | integration: `List_AfterCreate_ContainsTheCreatedOrder` |
| 23 | Given orders, when listed, then newest first, then by id (`OD-010`) | integration: `List_NoFilter_ReturnsSameAsUnfilteredOrderAndTotal`, `List_EqualCreatedAt_AreOrderedByIdAscending` |
| 24 | Given paging values, then defaults and clamping apply, and malformed values or a page above the cap give 400 (`OD-016`, `OD-025`, `OD-030`) | unit: `NormalizePaging_*`, `ComputeSkip_HugePage_DoesNotOverflow`; integration: `List_EmptyPaging_UsesDefaults`, `List_PageSizeOutOfRange_IsClampedNotRejected`, `List_MalformedPaging_ReturnsValidationProblemKeyedByParameter`, `List_PageAboveMaxPageNumber_Returns400KeyedPageWithFixedMessage` |
| 25 | Given a user over the list rate or concurrency limit, then 429 problem details (`OD-018`, `OD-029`) | integration: `List_BeyondPermitLimit_Returns429ProblemDetailsWithRetryAfter`, `List_LimitIsPerUser_AnotherUserIsUnaffected`, `List_ConcurrentRequestsOverTheLimit_Returns429AndOtherUsersAreUnaffected` |
| 26 | Given a database command that times out, then 503 problem details with `Retry-After` (`OD-025`, `OD-029`) | integration: `CommandTimeout_Returns503ProblemDetailsWithFixedTextAndNoExceptionText` |

### R2: currency and creator

| # | Given / when / then | Test |
|---|---------------------|------|
| 27 | Given a create with `currency` missing, `null` or empty, then 400 keyed `currency` and nothing is stored (`BQ-017`) | integration |
| 28 | Given a `currency` that is not exactly three uppercase letters A to Z (`eur`, `EU`, `EURO`, `E1R`, a padded value, a non-ASCII letter, a trailing newline), then 400 keyed `currency` (`BQ-017`) | unit + integration |
| 29 | Given three uppercase letters that are not an ISO 4217 code (`ZZZ`), then accepted (`BQ-017`, `OD-038`) | integration |
| 30 | Given the migrated database, then `currency` is `char(3) NOT NULL` with no default, and a direct insert without it or with a wrong shape is refused (`BQ-017`) | integration |
| 31 | Given a create with a currency, then the 201, the get and the list items return it unchanged, and the response fields in `models.ts` equal those of `OrderResponse` (`BQ-017`) | integration; unit: `OrdersFrontendParityTests.FrontendOrderResponseFields_EqualOrderResponseProperties` (new) |
| 32 | Given the list screen, then each row's Total cell shows the currency, a no-break space and the amount in the existing two-decimal `en-US` format (`EUR 1,250.00`), the header stays `Total`, and an item without a string `currency` gives the list's failed state (`BC-005`, `BQ-017`) | component |
| 33 | Given a token with `NameIdentifier`, then `created_by` holds it; given only `sub`, then `created_by` holds `sub` (`BQ-018`, `OD-026`) | integration |
| 34 | Given a body that sends `createdBy`, then it is ignored; the value comes from the token (`BQ-018`) | integration |
| 35 | Given any create, get or list response, then it carries no creator field (`BQ-018`) | integration |
| 36 | Given a token with neither claim, or a value longer than 255 characters or containing U+0000 (no fallback to the other claim, `TQ-035`), when create is called, then 403 and nothing is stored; a value of 255 is accepted; a blank `NameIdentifier` with a `sub` stores the `sub`, and a blank `NameIdentifier` without a `sub` gets 403 (WA-1); list and get stay available to a token with neither claim (`BQ-018`, `OD-026`) | integration; unit: an `OrdersAuthorization.CreatorId` theory (blank and U+0000 cases) |
| 37 | Given an empty order table, when the one new migration runs, then `currency` and `created_by` (`varchar(255)`) are added and the model has no pending changes (`BQ-017`, `BQ-018`, `TQ-033`) | integration: `Model_MatchesTheMigrations_HasNoPendingChanges` (stays green) plus a new migration test |
| 38 | Given any order row, when the migration runs, then it fails with a message citing `TQ-033`, nothing is changed and it is not recorded as applied | integration (own container) |

### R3: create hardening and observability

| # | Given / when / then | Test |
|---|---------------------|------|
| 39 | Given a name that is within 200 characters only after trimming, in a body within the size cap, then accepted and stored trimmed; over 200 after trimming, then 400 keyed `customerName` (`TQ-027`, `BQ-028`) | integration |
| 40 | Given a user over `RateLimiting:PermitLimit` creates per window, then 429 of the list's shape with `Retry-After`, and nothing is stored; another user is unaffected (`TQ-028`) | integration |
| 41 | Given more than `RateLimiting:ConcurrentRequestsPerUser` creates of one user in flight, then 429 of the same shape (no `Retry-After`, `OD-029`, `TQ-028`) | integration |
| 42 | Given the create budget is used up, then the list is still served, and the reverse (`TQ-028`) | integration |
| 43 | Given repeated reads by id, then neither limit applies (`TQ-028`, `OD-029`) | integration: `OtherOrdersEndpoints_AreNotRateLimitedByTheListPolicy` (window), `OtherOrdersEndpointsAreNotLimitedByConcurrency` (concurrency); R3 extends both to the create policy |
| 44 | Given a create body whose declared `Content-Length` exceeds `Orders:MaxCreateRequestBytes`, then 413 problem details; given an oversize body with no declared length (chunked), then 413, which may carry no problem body; nothing is stored in either case (`TQ-029`) | integration (see P-4 and P-8 under S5) |
| 45 | Given the default 8192, then an unpadded body with a 200-character name written fully as `\u` escapes is accepted (`TQ-029`, `BQ-028`) | integration |
| 46 | Given an invalid `Orders:MaxCreateRequestBytes`, then the host fails at start; the default is 8192 (`TQ-029`) | unit + integration |
| 47 | Given the host configuration, then console logs are JSON and include scopes (`TQ-031`) | integration |
| 48 | Given a successful create, then one structured application log is written with the order id; a rejected create writes none (`TQ-031`) | integration (captured logger) |
| 49 | Given a create or a name search, then no log message, state or scope contains the customer name or the subject id (`OD-012`, `BQ-018`) | integration (captured logger) |
| 50 | Given a 429 or a 5xx response, then the built-in .NET meters count it with its route and status (`TQ-031`) | integration (`MeterListener`) |
| 66 | Given a request that no limit applies to has been served first (a health check or a read by id), when a token with neither `NameIdentifier` nor `sub` has more than `RateLimiting:ConcurrentRequestsPerUser` list requests in flight, then 429; and in the reverse order, given such a token's list requests are held at the limit first, then a health check and a read by id are still served, not refused with 429 (`TQ-034`, `OD-026`, `OD-029`; numbered after R4, so that the numbers already cited stay) | integration (each order on its own host) |

### R4: Angular create-order form (refined by the S2b UX pass)

Exact texts are those of the Microcopy table under [S2b UX](#s2b-ux). A screen detail with no record of its own comes from the S2b define pass and is unverified in KB.

| # | Given / when / then | Test |
|---|---------------------|------|
| 51 | Given the screen, then a form landmark named "New order" above the list offers Customer name, Currency and Total, in that order, each label resolving to a `new-` id with no duplicate id; the currency is a free text input (WA-3), empty at render and after a success, with no default or preselection (`BQ-017`), no `maxlength`, `placeholder`, `datalist` or `text-transform`; all three fields have `autocomplete="off"` (`BQ-023` for the name; the other two from the S2b pass), `spellcheck="false"` and `aria-required="true"`; the currency has `autocapitalize="characters"`; "All fields are required." stands above the fields, and the currency and total have their S2b hints, linked by `aria-describedby` | component |
| 52 | Given values that pass the checks of criterion 64, when one submit event is dispatched, then exactly one `POST /api/orders` is sent to `API_BASE_URL` with the JSON body `customerName`, `totalAmount`, `currency`: name and currency as typed, the total as a JSON number (`'1250.5'` gives `1250.5`, `' 0.01 '` gives `0.01`); typing sends nothing (`BQ-016`, `BQ-025`) | component |
| 53 | Given a request in flight, then Create order has `aria-disabled="true"` and stays focusable, the fields are `readonly`, the status says the order is being created, and a second submit event sends nothing (`TQ-030`) | component |
| 54 | Given any 2xx with a valid order body, then the status shows the success text built from the body (`EUR 1,250.00`), with the filter sentence when a filter is applied; the three fields clear; focus goes to the form's Customer name; one list `GET` is sent for page 1 with the applied filters, never typed-not-applied ones, superseding a list request in flight; if that reload fails the list shows its own error and the success text stays (`BQ-016`, `OD-010`) | component |
| 55 | Given a 400 with the key `customerName`, `currency` or `totalAmount`, then each server message is shown as text next to its field (`BQ-024`), the field is `aria-invalid` and described by it, the alert shows the summary and any other keys' messages, and the first invalid field has focus; a 400 without those keys (or without `errors`) shows the alert-level text with the server's messages; the values are kept | component |
| 56 | Given a 401, then the screen says the user is not signed in; the values are kept and nothing is retried (`TQ-024`) | component |
| 57 | Given a 403, then the screen says the user may not create orders; the values are kept and nothing is retried (`BQ-018`) | component |
| 58 | Given a 429, then the screen says there were too many requests, shows the `Retry-After` seconds when readable ("a moment" otherwise), keeps the values and retries nothing (`TQ-028`, `OD-029`) | component |
| 59 | Given a 413, or another 4xx than 400, 401, 403 and 429, then the screen shows the fixed Microcopy text for that case, saying the order was not created (413 and "Other 4xx" differ), keeps the values and retries nothing (`TQ-029`) | component |
| 60 | Given a failure of unknown outcome (status 0, any 5xx including 503, a 2xx with an invalid body, a non-HTTP error), then the screen says to check the list before trying again (plus the filter sentence when a filter is applied), keeps the values, sends one list `GET` for page 1 with the applied filters and never sends the `POST` again by itself, also after timers advance; the form has no Try again or retry control; only a new user submit sends a `POST` (`TQ-030`) | component |
| 61 | Given a typed name, then it is never written to a URL, router state, web storage, a cookie, the console or client telemetry, and an `HttpErrorResponse` is never rendered or logged (`BQ-023`) | component (spies) |
| 62 | Given the API client, then the request type in `models.ts` mirrors `CreateOrderRequest` (`frontend/CLAUDE.md`, Contract check) | component (service) + unit (parity) |
| 63 | Given the form, then every control has a label, the form owns one `role="status"` and one `role="alert"` that exist from first render and are never removed, and it submits through its submit event (`BQ-016`; `frontend` skill) | component (role and label queries) |
| 64 | Given a name or currency blank after trim, a blank total, or a trimmed total that is not `^\d+(\.\d{1,2})?$` (`1,250`, `1.005`, `12e3`), when submitted, then no request is sent, the message for each field is shown and linked by `aria-describedby`, the alert shows the summary and the first invalid field has focus (`BQ-025`) | component |
| 65 | Given each row of the S2b state matrix, then it is reachable and shows its exact text (`BQ-016`) | component |

### Probe P-1: lone surrogate in the name (settled in R3)

A name containing a lone surrogate (`"\ud800"`) never answers 5xx; the outcome is under Probe outcomes (R3), P-1. It is covered by `OD-016` (an unreadable body is a 400, not a 500).

### Working assumptions (safe, reversible)

| Id | Assumption | Basis |
|----|-----------|-------|
| WA-1 | A blank claim value counts as absent for create; the claim chosen is `NameIdentifier`, else `sub`, and it is the value checked (length; U+0000, `TQ-035`) | reading of `BQ-018`; `OD-026` |
| WA-2 | A 503 on create is a failure of unknown outcome on the screen | a timed-out write may have committed; `TQ-030`, `OD-025` |
| WA-3 | The currency is a free text input, with no list to pick from (kept by the S2b pass); no business list of accepted currencies exists | `BQ-017` |

## Scope

In: the baseline endpoints (R1); currency and creator with one migration, and the currency on the list screen (R2); create limits, the limiter-key fix (criterion 66), body cap, trim-then-validate, JSON logs, the create log, the meter test and the missing tests (R3); the create-order form (R4).

Out: editing a draft and all state transitions, with their audit trail (`BC-001`; `VS-005` Scope); search and filters (`VS-004`).

Deferred:

| Item | Why | Revisit |
|------|-----|---------|
| Order lines, tax, computed total | `BQ-019`, `OD-039` | before or at the `VS-002` pickup (`BC-002` copies lines) |
| ISO 4217 membership or an accepted-currency list | `BQ-017`, `OD-038` | `OD-038` expiry or first billing use |
| Amount filter | `OD-015` says it is reconsidered when the currency column lands; not part of this slice | as a new scope item |
| Retention of `created_by` | open (`BQ-029`); working assumption: kept as long as the order | privacy role, before the first deployment holding real data |
| Per-caller rights to create (they attach at `orders-create`) | `BQ-021`, `OD-040` | before non-staff identities can obtain tokens |
| User-facing wording of the server validation messages | `BQ-024`: shown as is | at the real-user test due before release (`BQ-015`) |
| Idempotency | `TQ-030`, `OD-041` | `OD-041` expiry |
| OTLP export, dashboards, alarms, deployment-side log redaction | `TQ-031`, `OD-042`, `OD-027` | `{{DEPLOY_TARGET}}` selection |
| Playwright journey, 320 px, axe, real Enter key | `TQ-032`, `OD-043` (`TQ-023`, `TQ-024`) | a Playwright rung |
| Stricter name characters | `BQ-022` | on a recorded need |

The close-out PR also fixes drift found by the baseline audit: the `README.md` "What is tested vs not" frontend row, the `VS-004` row in `docs/concepts/06-vertical-slices-and-planning.md`, the endpoint-rule excerpt in `docs/presentation/quorum-framework.md`, and the `VS-004` figures in `kb/chunks/QF-022-priority-scoring.md` (effort 2, priority 5.00; `INDEX.md` has 3 and 3.33). [Done 2026-12-15: all four are fixed in the close-out.]

## Carried items

Closure test of 2026-12-15 (guide, section 7, "Closing a slice"). The independent closure audit found 65 of 66 criteria proven; the last, the `text-transform` clause of criterion 51, is covered by `CR-47` in `frontend/src/app/features/orders/order-create.component.spec.ts`, which this PR adds. This PR is the slice's last code PR under guide section 7: it adds two tests (`CR-47` and `OrdersEndpointsTests.Create_TotalBeyondDecimalOrNull_ReturnsBadRequestWithoutFieldKeysAndStoresNothing`), so the rule for a separate docs-only close-out PR does not apply. Carried: none. Waived: none (`OD-038` to `OD-043` accept risks but waive no criterion). 20 items remain: 10 optional and 10 not blocking. The class "not blocking" is not in the guide; it is the working assumption of `TQ-052` (open, tech lead). Most of the ten touch a security, access, personal-data or data-integrity control, so the guide does not allow "optional": the control decided for this slice is present and tested, and nobody carries or waives the rest. `TQ-036` is different: an open record on an Immutable Rule with a working assumption, not polish; `TQ-052` covers both kinds. Of the ten, four are open records (`BQ-029`, `TQ-036`, `TQ-049`, `TQ-050`) and six rest on decided or answered records (`OD-040` with `BQ-021`, `OD-027` with `OD-012`, `OD-041`, `OD-038`, `OD-039`, and `TQ-024`, answered). Each row is removed by the slice or record that finishes the item.

| Item | Class | Owner slice or record | Why it does not block |
|------|-------|-----------------------|-----------------------|
| Amount filter | Optional | `OD-015` | never an acceptance criterion; reconsidered as a new scope item (Deferred) |
| User-facing wording of the server validation messages | Optional | `BQ-024` | shown as is by decision; revisited at the real-user test due before release (`BQ-015`) |
| Stricter name characters | Optional | `BQ-022` | only NUL is rejected by decision; revisit on a recorded need |
| Metric export, dashboards and alarms | Optional | `TQ-031`, `OD-042`, `OD-046` | built-in meters are in place (criterion 50); export waits for the deployment target |
| Playwright journey; axe scan, screen-reader, phone-keyboard and forced-colours checks not run in R4 | Optional | `TQ-032`, `OD-043`, `OD-046` | no criterion needs a browser (`TQ-032`); the R4 manual check is recorded under "Manual browser check (R4)" |
| The S2b "Deferred" polish items (name-length hint, unsaved-typing warning, highlighting the new row, automatic clearing of filters) | Optional | none | polish; never an acceptance criterion |
| A total of about 30 digits or more gets a 400 that names no field, so the screen says only "The order was not created." | Optional | `OD-016` | `OrdersEndpointsTests.Create_TotalBeyondDecimalOrNull_ReturnsBadRequestWithoutFieldKeysAndStoresNothing` proves a 400 with an empty body and nothing stored, for `1e+30` and `null`; criterion 55 covers the screen state |
| Bare 400 or 413 for unreadable or chunked bodies | Optional | `OD-016`, `TQ-029`, R3 accepted risk (b) | accepted by those records; nothing is stored (P-1, P-8) |
| OpenAPI entries for 401, 403, 413 and 429 | Optional | none | deferred in the Design "Simplicity" paragraph; no orders endpoint documents middleware statuses today |
| `CR-47` does not see the global `src/styles.css`, which sets no `text-transform` today; a Chromium check on 2026-12-15 showed the typed value unchanged | Optional | none | the component stylesheet is covered; no rule exists in the global file |
| Retention of `created_by` | Not blocking (`TQ-052`) | `BQ-029` (privacy-owner), `OD-046` | working assumption: kept as long as the order; answer before the first deployment holding real data |
| Blank `NameIdentifier` in the limiter partition | Not blocking (`TQ-052`) | `TQ-049` | as built (`OD-026`); users with a blank `NameIdentifier` share one bucket, so one can use up the others' budget; not a bypass |
| Rate and concurrency limits counted per process | Not blocking (`TQ-052`) | `TQ-050` | per-process counting is the working assumption; decide with the deployment target |
| `!` in test projects (Immutable Rule 4) | Not blocking (`TQ-052`) | `TQ-036` | an open record with a working assumption (the rule applies, new test code avoids `!`) is not on the closed list (CL-5); the lines are in test projects only, and the record counts them; nobody has accepted them |
| Per-caller rights to create | Not blocking (`TQ-052`) | `OD-040`, `BQ-021` | any authenticated caller with a usable subject claim may create, by decision (accepted risk, expires 2027-05-29); re-decided before non-staff identities can obtain tokens; a create-only role would attach at `orders-create` |
| Deployment-side log redaction, and criterion 49 holding only at the shipped log levels | Not blocking (`TQ-052`) | `OD-027`, `OD-012` | the shipped levels are tested; redaction is deployment work (R3 accepted risk (a)) |
| Duplicate drafts after an unknown outcome | Not blocking (`TQ-052`) | `OD-041` | accepted risk; the screen says to check the list before trying again |
| Currency membership (ISO 4217) | Not blocking (`TQ-052`) | `OD-038` | only the three-letter shape is checked, by decision (`BQ-017`) |
| Caller-entered total without order lines | Not blocking (`TQ-052`) | `OD-039` | accepted risk; bounds and two decimals are enforced (`BQ-020`); the `VS-002` pickup must resolve order lines first (`BQ-019`) |
| `AUTH_TOKEN` is not wired, so a real create answers 401 until an identity provider is connected | Not blocking (`TQ-052`) | `TQ-024` (answered) | decided: `VS-004` R3 has no sign-in flow, and no slice adds one yet; the screen shows the 401 state (criterion 56) and the API's auth decision is unchanged |

## Design

S3 design (solution-architect, 2026-11-29, against `8ca36e9`). This is the single copy; the readiness analysis links here. Skills: `database`, `writing-postgresql-migrations`, `creating-dtos-and-validation`, `backend`, `creating-configuration-options`, `implementing-observability`, `writing-integration-tests`, `creating-angular-api-clients`, `frontend`, `writing-angular-tests`.

### Decisions

| Decision | Chosen | Rejected, and why |
|----------|--------|-------------------|
| Rows that exist at migration time (`TQ-033`) | the migration aborts when `order` has any row; single step; migrate first, then start the API (precedent `OD-007`) | nullable columns (breaks `NOT NULL`, `BQ-017`); a placeholder or default (invents a value, `OD-015`); deleting rows; expand and contract (nothing to backfill from) |
| Where the 403 lives | a second authorization policy, `orders-create`, on `POST` only, in `OrdersAuthorization`. It requires a usable creator id (`WA-1`; present, at most 255 characters, no U+0000, `TQ-035`). The authorization middleware runs it, so a token without one is refused before the limiter, the body and validation. List and get keep only `orders`. `orders` stays the seam for all orders endpoints; `orders-create` is where create-only rights attach (`OD-040` History) | a check in the handler (runs after body binding and spends the create budget); a requirement on `orders` (would also refuse list and get, against criterion 36) |
| Second rate-limit policy (`TQ-028`) | `orders-create`: a fixed window built from the same `RateLimiting` values. The `GlobalLimiter` covers both policy names and its partition key is the pair (policy, user), so each policy has its own slots. A request that no limit applies to gets the pair (empty, empty), which no limited request can produce because a limited key always carries a policy name. At `8ca36e9` the no-limit partition and the limited partition of a user without a subject claim both use the key `anonymous`, so whichever is created first wins, and the defect works in both orders (`TQ-034`, criterion 66): if the no-limit partition is first, such a user runs without a concurrency limit; if that user's limiter is first, requests meant to be unlimited (health checks, read by id, create) share its slots and are rejected while they are held. A reviewer confirmed this with a probe of the limiter library, not of the running application | the `GlobalLimiter` as it is: it matches the list policy only and partitions by user alone, so list and create would share slots (`TQ-028` option 3) |
| Body cap (`TQ-029`) | two parts with one value, `Orders:MaxCreateRequestBytes`, read once at mapping. (1) The built-in `IRequestSizeLimitMetadata` on `POST` (`RequestSizeLimitAttribute`): the server stops any longer body while it is read, chunked bodies included. Outside Development the framework likely answers that itself with a bare 413, which never reaches `DatabaseTimeoutProblem.SelectStatusCode` (see the `Program.cs` comment on `BadHttpRequestException`; P-8). (2) A small middleware, `src/Api/Common/RequestBodyLimit.cs`, registered after `UseRateLimiter`. When the endpoint carries that metadata and the declared `Content-Length` is larger, it answers 413 through `IProblemDetailsService` before binding. Criterion 44 asserts case (2) with length-declared content (`PostAsJsonAsync` declares no length) and case (1) by status and no stored row; P-4 and P-8 record what case (1) answers. Nothing is stored in either case, and a bare 413 is accepted for case (1) (`TQ-029`) | an endpoint filter (it runs after binding); one server-wide limit (not per endpoint) |
| Trim, then validate (`TQ-027`) | `CreateOrderRequest.Normalized()` trims the name null-safely (`CustomerName?.Trim()`), so a missing or `null` name reaches validation and stays a 400, never a 500 (criterion 11); a `!`, if the compiler needs one, carries the comment of Immutable Rule 4. The endpoint validates the normalized request, and the service stores it as given (its `Trim` moves out) | trimming after validation (the code at `8ca36e9`) |
| Logs (`TQ-031`) | `src/Api/appsettings.json`: `Logging:Console:FormatterName` `json` and `Logging:Console:FormatterOptions:IncludeScopes` `true`. One source-generated `[LoggerMessage]` in `OrdersService` (made `partial`) after `SaveChangesAsync`, carrying the order id only | an OpenTelemetry package (`OD-042`) |
| Meters (`TQ-031`) | the built-in meter `Microsoft.AspNetCore.Hosting`, histogram `http.server.request.duration`, tags `http.route` and `http.response.status_code` (confirmed by P-7) | a custom counter (duplicates the built-in) |
| Create form placement | a standalone `OrderCreateComponent` (selector `app-order-create`), a sibling placed above `<app-orders>` (UXB-3), wired by the app shell `frontend/src/app/app.ts`. It outputs `created` after a success and after an unknown outcome; the shell then calls the public `OrdersComponent.refresh()`, which sends page 1 with the applied filters through the existing `send` path. For the filter sentence, the shell binds the list's public read-only `filtersApplied` signal to the form's input of the same name | a child inside `OrdersComponent` (the list spec's helpers take the first `role` and label and match `/api/orders` by URL only, UXB-3); a signal store (one event and one flag, one consumer each); a routed page (the app has no router) |

`POST /api/orders` precedence: 401 (authentication), then 403 (`orders-create`), then 429 (concurrency, then window), then 413 (body over the cap) or 400 (unreadable JSON), then 400 (validation, camelCase keys), then 201.

Simplicity: the extras are one authorization policy, one rate-limit policy, one option, one small middleware (the only way to answer a 413 problem before binding) and one sibling component, each with its reason above. There is no new project, interface, package or store. Deferred: OpenAPI entries for 401, 403, 413 and 429 (no orders endpoint documents middleware statuses today, so `OpenApi_InDevelopment_DocumentsTheOrdersResponseStatuses` stays as is); the Scope deferrals.

| Layer | Change |
|-------|--------|
| Data | `Order.Currency` is `char(3) NOT NULL` with check `ck_order_currency`, `currency ~ '^[A-Z]{3}$'` (P-5). `Order.CreatedBy` is `varchar(255) NOT NULL`. Both are `required`, with the constants `Order.CurrencyLength` and `Order.CreatedByMaxLength`, and the check text is built once in `OrderConfiguration`, like `StatusCheck`. There is one migration, `AddOrderCurrencyAndCreator`. First, a `DO` block raises `VS-001: % order row(s) exist; currency and created_by have no value to give them (TQ-033, OD-015). Migrate an empty order table.` Then it adds both columns with no `defaultValue` (the scaffolder emits `defaultValue: ""` for a required string; remove it, P-6), then the check. One transaction, so an abort changes nothing and records nothing. A row inserted after the check still fails `ADD COLUMN ... NOT NULL`. Down drops the check and both columns and is lossy (`TQ-033`). No index |
| API | R2: `CreateOrderRequest.Currency` with `[Required]` and a new `[CurrencyCode]` (length 3 and every character `char.IsAsciiLetterUpper`, so a padded value or a trailing newline fails; the message never echoes input). `OrderResponse.Currency`; no response carries the creator. `OrdersAuthorization.CreatorId(ClaimsPrincipal)` returns the first non-blank of `NameIdentifier` and `sub`, or null when there is none, or the chosen value is longer than 255 or contains U+0000, with no fallback to the other claim (`TQ-035`). `AddOrdersPolicy` registers `orders-create` next to `orders`, so `Program.cs` is unchanged in R2. R2 also updates the `OrdersAuthorization` doc comment: `orders` is the seam for all orders endpoints, `orders-create` is where create-only rights attach. The policy and the handler both use `CreatorId`; in the handler, a null throws (the policy makes that unreachable, so no `!` is needed). The service becomes `OrdersService.CreateAsync(request, createdBy, ct)`. R3: `OrdersRateLimit.CreatePolicyName`; `OrdersOptions.MaxCreateRequestBytes` `[Range(2048, 1_048_576)]`, default 8192 (the lower bound keeps the largest unpadded valid body, criterion 45, under the cap; a body padded beyond the cap gets 413); named amount bounds on `CreateOrderRequest` citing `BQ-020`; `Normalized()`; the create log |
| Frontend | R2: `OrderResponse.currency` and a one-line `ORDER_RESPONSE_FIELDS` in `models.ts`, checked against `Dtos.cs` by `OrdersFrontendParityTests`; the `isOrder` guard in `orders-response.ts` requires it; the total cell in `orders.component.html` shows it as the currency, U+00A0 and the amount (S2b). R4: `CreateOrderRequest` and a one-line `CREATE_ORDER_FIELDS` in `models.ts`; `OrdersApiService.create` (`POST` with a JSON body to `API_BASE_URL` + `/orders`, never retried); `order-create-response.ts` maps a create answer to a state: success (any 2xx with a valid order), field errors, other 400, 401, 403, 413, 429 with `Retry-After`, other 4xx, or unknown outcome (status 0, a 5xx, a 2xx with an invalid body, a non-HTTP error). It reuses the helpers of `orders-response.ts`, now exported; `waitText` moves there from `orders.component.ts`. `classifyOrdersError` stays list-only: its keys are filter keys and its 503 is a retry state. `OrderCreateComponent`, `OrdersComponent.refresh()` and `filtersApplied`, and the shell wiring as under Decisions |
| Ops | Migrate first, then start the new API; an old instance or a client without `currency` fails after the migration (`BQ-017`, `OD-024`). A local database that holds orders is emptied or recreated before migrating. New keys in `src/Api/appsettings.json`: `Orders:MaxCreateRequestBytes` and the two `Logging:Console` keys. There is no deployment configuration (`{{DEPLOY_TARGET}}`) and no infrastructure change. The R2 migration is reviewed before any shared environment (Immutable Rule 2) |

Test identity: `TestAuthHandler` reads a new header, `X-Test-Subject-Claim`: `sub` issues only `sub`, `none` issues no subject claim, and without the header it issues `NameIdentifier` as today. Long values go through `X-Test-User`. The blank-claim and U+0000 cases of criterion 36 are covered by a unit test of `OrdersAuthorization.CreatorId`, which takes a `ClaimsPrincipal`.

### Risks

| Risk | Handling |
|------|----------|
| Local databases with orders | the abort message names the cause and the record; empty or recreate the database |
| Old instance during a deploy | migrate first, then start; no side-by-side instances (as `OD-007`) |
| Scaffolded `defaultValue: ""` | removed in review; criterion 37 asserts `column_default` is null; P-6 |
| Body cap not observable in `TestServer` | case (2) is middleware, so `TestServer` sees it; case (1) is checked with a factory using `UseKestrel()` (present in `Microsoft.AspNetCore.Mvc.Testing` 10.0.14); P-4, P-8 |
| Meter measurements from parallel test hosts, or recorded after the response | filter on the host's `IMeterFactory` scope; await the measurement with a timeout, never sleep |
| `LoadMeasurementTests` is explicit, so CI never runs its seed | R2 amends the `INSERT`; P-9 runs it small |
| `OrdersRateLimit.PartitionKey` takes a blank `NameIdentifier` as present; `CreatorId` skips it (`WA-1`) | not changed: `OD-026` keeps the partition as built. The two differ only for a token with a blank `NameIdentifier`; the effect is coarser throttling, not a bypass. Whether to revisit it is asked in `TQ-049` |
| Two components on one page both use `/api/orders` | the form is a sibling, so `orders.component.spec.ts` still renders the list alone; `app.spec.ts` covers the wiring |

## Dependencies

Hard: none. Soft: none. Dependents: `VS-002` (no waiver), and `VS-004` and `VS-005` (waivers `OD-006`, `OD-008`, `OD-035`).

## Rungs

| Rung | Content | Criteria | Files | PR |
|------|---------|----------|-------|----|
| R1 | baseline: create, list and get endpoints, entity, `InitialCreate` | 1-26 | built: `src/Api/Features/Orders/`, `src/Infrastructure/` | n/a (example) |
| R2 | currency and creator: entity, one migration, create and response contract, the `orders-create` policy (403), `models.ts`, list shows currency | 27-38 | `src/Infrastructure/Persistence/Entities/Order.cs`, `Persistence/Configurations/OrderConfiguration.cs`, `Migrations/<timestamp>_AddOrderCurrencyAndCreator.cs` (and `.Designer.cs`, `AppDbContextModelSnapshot.cs`); `src/Api/Features/Orders/{Dtos,OrdersService,OrdersEndpoints,OrdersAuthorization}.cs` (the last also its doc comment); `frontend/src/app/features/orders/{models.ts,orders-response.ts,orders.component.html}` and its specs; `tests/Api.UnitTests/OrdersFrontendParityTests.cs`; docs: `src/Api/CLAUDE.md` (Endpoints row: the second policy on create), the `VS-004` spec (CM-6 and RS-9 catalogue rows, notes on the R3 contract, revision-log rows), `TQ-035` | [#23](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/23) (merge commit `dac2150`) |
| R3 | rate and concurrency limit, the limiter-key fix, body cap, trim-then-validate, amount constants, JSON logs, create log, meter test, missing behaviour tests | 39-50, 66, and the R3-added tests of criteria 2, 3, 5-12, 14, 20-22 | `src/Api/Features/Orders/{OrdersRateLimit,OrdersEndpoints,Dtos,OrdersService}.cs`, `src/Api/Options/{OrdersOptions,RateLimitingOptions}.cs` (the latter comments only), `src/Api/Common/RequestBodyLimit.cs`, `src/Api/Program.cs`, `src/Api/appsettings.json`; no frontend change; docs: `src/Api/CLAUDE.md` (Limits row: limits are per user and per policy, create has its own; the body cap; Errors row for the 413 if needed), the `VS-004` spec (a clarification, written in R3, that its contract line "Rate limit: the list endpoint only" changes, with a revision-log row) | [#30](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/30) (merge commit `197480e`) |
| R4 | Angular create-order form; the PR records a manual headless-browser check with a mocked API (`TQ-032`) | 51-65 | `frontend/src/app/features/orders/`: `order-create.component.{ts,html,css,spec.ts}`, `order-create-response.ts` (and spec), `models.ts`, `orders-api.service.ts` (and spec), `orders-response.ts` (exports, `waitText`, and `DISPLAY_LOCALE` and `TOTAL_FORMAT` moved here from the list component), `orders.component.{ts,html,spec.ts}`; `frontend/src/app/app.ts` and `app.spec.ts` (new); `frontend/src/app/core/auth.interceptor.spec.ts` (tests only); `tests/Api.UnitTests/OrdersFrontendParityTests.cs` | [#33](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/33) (merge commit `8bdda77`) |

Each rung merges on its own and leaves the product working. R2 changes the create contract and the frontend response type in the same PR; no TypeScript create request exists until R4, which adds it with a parity test. R3 changes no shape; it adds 413 and 429 to create, a caller without a subject claim is now always concurrency limited on the list, and its slots are no longer shared with unlimited requests (criterion 66). R4 adds frontend files, a public method and signal on the list component, and one parity test.

| Rung | New tests | Amended tests |
|------|-----------|---------------|
| R2 | a new `OrderCurrencyAndCreatorMigrationTests` with its own container: criterion 37 (column types, `NOT NULL`, `column_default` null), 38 (migrate to `AlignOrderStatusesToBc001`, insert with the old columns, migrate forward: the error cites `TQ-033`, the row is unchanged, the migration is not applied), 30 (a raw insert without `currency`, or with `eur`, `EU`, `E1R` or `ÉUR`, is refused, P-5), and a Down test. In `OrdersEndpointsTests`: 27-29, 31, 33-36 (using `X-Test-Subject-Claim` and values of 255 and 256 characters; the row count is unchanged after a 403), with `Create_NoSubjectClaimAndAnUnusableBody_IsRefusedWithForbiddenBeforeTheBody` (the 403 comes before the body is read) and `OrdersEndpoints_OnlyCreateCarriesTheOrdersCreatePolicy` (18). Unit: a `CurrencyCode` theory (28), a `CreatorId` theory (36: blank `NameIdentifier` with and without `sub`, no claim, 255 and 256, U+0000), and `OrdersFrontendParityTests.FrontendOrderResponseFields_EqualOrderResponseProperties` (31). Component: `EUR 1,250.00` in the rows (32); the guard rejects an item without a currency | the `OrdersEndpointsTests` bodies gain `currency`; `OrdersSearchTests.SeedAsync` sets `Currency` and `CreatedBy`; in `OrderStatusMigrationTests`, every `MigrateToAsync(null)` targets `StatusMigration` (they test the status migration and insert the old column set; `InsertRawAsync` stays); the `LoadMeasurementTests` seed `INSERT` adds both columns (P-9); the frontend fixtures gain `currency`; `CM-6` in `orders.component.spec.ts` (the total cell gains the currency), with the `CM-6` catalogue row and a revision-log row in the `VS-004` spec |
| R3 | `RateLimitAndTimeoutTests`: 40, 41, 42 (both directions, window and concurrency), and 66 in both orders (each on its own host instance, so it controls which request is served first: the unlimited one, or the claimless list request held at the limit, followed by a health check and a read by id; the token is `X-Test-Subject-Claim: none`). A new `BodySizeLimitTests`: 44 and 45 on the shared factory, and the chunked case on a Kestrel factory (P-4, P-8). 46: `OptionsValidationTests` and `HostStartValidationTests`. A new `ObservabilityTests`: 47 (the host's bound `ConsoleLoggerOptions` and `JsonConsoleFormatterOptions`), 48-49 (a test `CapturingLoggerProvider` with `ISupportExternalScope` checks messages, state and scope values), 50 (`MeterListener`; a 429 from create and a 500 from `BoomRoute`). `OrdersEndpointsTests`: 39, the R3-added tests of criteria 2, 3, 5-11, 14, 20-22, and P-1; `OptionsValidationTests`: the bidirectional case of 12 | `OtherOrdersEndpoints_AreNotRateLimitedByTheListPolicy` and `OtherOrdersEndpointsAreNotLimitedByConcurrency` are extended to the create policy (43); `TinyLimitsApiFactory` gains `HoldCreateRoute` under the create policy, with its own hold pair |
| R4 | `order-create.component.spec.ts` (51-61, 63-65), `orders-api.service.spec.ts` (52, 62), `order-create-response.spec.ts`, `orders.component.spec.ts` (`refresh()` sends page 1 with the applied filters, not typed ones, and supersedes a request in flight; `filtersApplied`; 54, 60), `app.spec.ts` (`created` after a success and after an unknown outcome leads to the list `GET`; the filter flag reaches the form; 54, 60), `OrdersFrontendParityTests.FrontendCreateOrderFields_EqualCreateOrderRequestProperties` (62) | `orders-response.spec.ts` where the helper exports change |

## Revision log

| Date | Change |
|------|--------|
| 2026-11-29 | Spec created and readiness analysis written (S1, S2, S4, S5; S2b and S3 pending) against `8ca36e9`; `BQ-016` to `BQ-023`, `TQ-027` to `TQ-032` recorded as answered and `OD-038` to `OD-043` as accepted risks, all under the owner's in-session delegation (requirements-analyst) |
| 2026-11-29 | S3 design written (Design, Rungs, readiness S3); `TQ-033` recorded as answered under the owner's in-session delegation; criteria 38 and 43 cite the records and tests; probes P-5 to P-9 added; Effort stays 3 (solution-architect) |
| 2026-11-29 | S2b UX written and its clarifications folded into criteria 32 and 51-65 (64 and 65 new); the create form is the sibling `OrderCreateComponent` wired by the app shell (session decision, replacing the child component of the S3 design); Design, Rungs files and test lists updated; `BQ-024` to `BQ-027` recorded as answered and `TQ-029` states the option range, under the owner's in-session delegation; `QF-022` added to the close-out drift list; result now `Ready` for R2, R3 and R4 (requirements-analyst) |
| 2026-11-29 | Review fixes to the planning docs: create seam (`orders` for all orders endpoints, `orders-create` for create-only rights); name length recorded (`BQ-028`); retention recorded as open and non-blocking (`BQ-029`); bare 413 accepted for a body with no declared length (`TQ-029`); criteria 16, 21, 36, 39, 44, 45, 51 and 60 made precise, record ids or "as built" added to criteria, criterion 66 added (R3, the no-limit partition key); null-safe trim; R2 and R3 test and doc lists completed; the pass-item mapping table removed; dependency and probe wording corrected. Result unchanged (requirements-analyst) |
| 2026-11-29 | Last fixes to the planning docs: the limiter-key defect recorded as `TQ-034` and stated in both orders (Design, criterion 66 with the reverse case, R3 tests, S5); criterion 21 names the binding-failure 400; the `BQ-021` row and the accepted-risk line follow the `orders-create` narrowing. Result unchanged (requirements-analyst) |
| 2026-11-30 | R2: `TQ-035` (U+0000 in the subject id, 403, no fallback) recorded and added to criterion 36, WA-1, Grounding, Design, the R2 test list and S5; the Risks row on the limiter's blank-claim handling states why it is not changed (`OD-026`); two built R2 tests named (criterion 18, R2 test list); probe outcomes P-5, P-6 and P-9 and the R2 pickup delta recorded (documentation-curator) |
| 2026-11-30 | Rungs table: the PR of R2 set to #23 (merge commit `dac2150`) (session) |
| 2026-12-01 | R3 (create hardening and observability) in review: probe outcomes P-1 to P-4, P-7 and P-8 recorded; "pending" wording cleared in criteria 3 and 11, the P-1 section, the Meters row and the S3 risk "Body cap in the test host"; "R3 accepted risks and limits" note added; `TQ-036` (Immutable Rule 4 in tests, open, non-blocking) recorded and listed in Gaps, S1 and S5; the R3 PR column stays `-` until the PR exists (documentation-curator) |
| 2026-12-15 | R3 pickup delta row added to the Pickup delta log, recorded at the merge of `main` (`4575b1a`) into the R3 branch, not at pickup; result: deltas, none material, no change to any criterion; `TQ-036` now quotes the reworded Immutable Rule 4 (documentation-curator) |
| 2026-12-15 | R3 security review: `TQ-049` (blank `NameIdentifier` in the rate-limit partition) and `TQ-050` (per-process rate limits with several instances) recorded as open and non-blocking; added to Gaps, the S1 open-records row and the S5 table; the Risks row on `PartitionKey` points at `TQ-049`; no criterion, status, Rung or PR change (documentation-curator) |
| 2026-12-15 | Rungs table: the PR of R3 set to #30 (merge commit `197480e`) (session) |
| 2026-12-15 | R4 (commit `6a4874d`) in review: R4 pickup delta row added; `BQ-030` (list refresh while a filter error shows, answered, option 1) added to Grounding, Gaps, the S2b state matrix (dated note) and the S5 table; no criterion changed, none marked met, the manual browser check is still pending; the R4 PR column stays `-` until the PR exists (documentation-curator) |
| 2026-12-15 | R4 review fixes (commit `b20cfa5` and later work): the `BQ-030` note in the S2b state matrix and the Grounding row now state the built scope and ends of the incomplete-date hint (`incompleteDateKept`, the blur recheck); the Rungs R4 Files cell adds `orders.component.html`, `auth.interceptor.spec.ts` (tests only), and `DISPLAY_LOCALE` and `TOTAL_FORMAT` in `orders-response.ts`; the manual headless-browser check is now done and recorded under "Manual browser check (R4)" (axe scan, screen readers and phone keyboards not run), which supersedes "still pending" in the previous row; no criterion changed, none marked met; the R4 PR column stays `-` (documentation-curator) |
| 2026-12-15 | Rungs table: the PR of R4 set to #33 (merge commit `8bdda77`); the S2b "Manual only" row notes the checks that were not run in R4 (session) |
| 2026-12-15 | Close-out (closure test, guide section 7): new section "Carried items" (20 items remain: 10 optional, 10 not blocking under the `TQ-052` working assumption, of which 4 are open records and 6 rest on decided or answered records; nothing carried or waived); the Scope drift paragraph notes all four fixes are in the close-out; the placeholders "new in R3" in the test column of criteria 2, 5-8, 14, 20, 22 and the partial ones in 9, 10, 12 and 21 replaced by the test names found in `tests/` (the remark that the 201-character test asserts the status only is removed from criterion 9: it also asserts the key); the acceptance-criteria intro and the R3 rows of both Rungs tables name tests on `main` and explicit criteria instead of "every new in R3 test"; this PR is the slice's last code PR (guide section 7) because it adds `CR-47` (criterion 51's `text-transform` clause, the 66th criterion proven; 65 of 66 before it, per the closure audit) and `Create_TotalBeyondDecimalOrNull_ReturnsBadRequestWithoutFieldKeysAndStoresNothing`. The slice is `Done` in `INDEX.md` (documentation-curator) |

---

# Readiness analysis: VS-001

Baseline commit: `8ca36e9` (2026-11-29, `main`). Analyst: `requirements-analyst`. Result: **`Ready` for R2, R3 and R4**: S1 to S5 are done (S2b and S3 on 2026-11-29) and no open BQ or TQ record blocks a rung (`BQ-029` is open and non-blocking). R1 is already on `main`; the rungs are built in ladder order.

## S1 Ground

| Question | Finding | Source |
|----------|---------|--------|
| What must the product do? | A draft is edited freely (no initial state is named; `OD-007` makes it `draft`); state changes record time and acting user; amounts have two decimals and a currency; one currency per order; the total is the sum of rounded line totals; an invoice copies lines and currency | `BC-001`, `BC-005`, `BC-002`, `OD-007` |
| Prior decisions that apply | Money type and currency column; NUL rejection; camelCase error keys; explicit parsing and 400s; visibility; limits and timeouts; partition claim; no API version; client handling of the name; no-store | `OD-001`, `OD-020`, `OD-019`, `OD-016`, `OD-011`, `OD-018`, `OD-025`, `OD-029`, `OD-030`, `OD-026`, `OD-024`, `OD-012`, `BQ-010`, `TQ-025` |
| Open records touching this slice | `TQ-017` (search index; open, non-blocking, belongs to `VS-004`); `BQ-029` (retention of `created_by`; open, non-blocking); `TQ-036` (Immutable Rule 4 in tests; open, non-blocking, added 2026-12-01); `TQ-049` (blank `NameIdentifier` in the rate-limit partition; open, non-blocking, added 2026-12-15); `TQ-050` (per-process rate limits with several instances; open, non-blocking, added 2026-12-15) | `TQ-017`, `BQ-029`, `TQ-036`, `TQ-049`, `TQ-050` |
| Silent or conflicting | Silent: who creates, amount bounds, name length, characters and trimming, retention of the creator id, create limits, body size, idempotency, observability scope, create screen, browser tests, and (from S2b) form error wording, client checks and frequency of use. Conflicting: no currency and no acting user in the code; caller-entered total | `BQ-016` to `BQ-026`, `BQ-028`, `BQ-029`, `TQ-027` to `TQ-032` |

Business KB: `stats` shows 39 chunks; searches on creation, who may create, customer name, currency, lines and acting user returned no rule beyond `BC-001`, `BC-002` and `BC-005`.

Landed facts at the baseline (code, not KB): create, get and list in `src/Api/Features/Orders/`; the list and search screen in `frontend/src/app/features/orders/` (`VS-004` R3); no create screen and no TypeScript create request type; no currency and no creator column; no order lines; `POST` has no rate, concurrency or body limit; create validates the name length before trimming; no JSON logging, no `ILogger` use under `src/` and no metric export.

### Migration review note: `InitialCreate`

`src/Infrastructure/Migrations/20261118161849_InitialCreate.cs` was reviewed in the baseline audit of 2026-11-29: column types, primary key, index `ix_order_created_at` and check constraint are sound. The one defect is the missing currency column (`BC-005`, `OD-001`), fixed in R2. The creator column is a requirement of `BQ-018`, added in the same R2 migration. The later change of the status vocabulary, `AlignOrderStatusesToBc001`, is accepted by `OD-007`. The R2 migration still needs its own review before any shared environment (Immutable Rule 2).

### Alignment check (steps 1-5)

Chunks read: `BC-001`, `BC-002`, `BC-005`. Records recalled: those cited in S1 and S5. The step 6 record travels to each code PR under `Alignment check`.

| Class | Items |
|-------|-------|
| Confirmed | a new order is `draft`, a `BC-001` state (initial state decided by `OD-007`); two decimals, `numeric(18,2)`, one `char(3)` currency per order (`BC-005`, `OD-001`, `BQ-017`); creator and timestamp recorded on create from R2 (`BC-001`, `BQ-018`); NUL rejection, camelCase keys, 400 handling (`OD-020`, `OD-019`, `OD-016`); visibility and policy (`OD-011`); partition claim (`OD-026`); no version segment (`OD-024`) |
| Contradicted, accepted by a record | the total is caller-entered, not the sum of line totals (`BC-005`; `BQ-019`, `OD-039`); ISO 4217 membership is not checked (`BC-005`, `OD-001`; `BQ-017`, `OD-038`). `BC-005` stays as the business rule and the code is behind it (`BQ-027`) |
| Missing, deferred by a record | the acting user is recorded for creation only; no other state change is built (`BC-001`; `BQ-018`, `VS-005` Scope); order lines, and so line rounding and the other-currency line rejection (`BC-005`; `BQ-019`), which `VS-002` needs (`BC-002`) |
| KB silent (unverified in KB) | who may create (`BQ-021`); amount bounds (`BQ-020`); name length, characters and trimming (`BQ-028`, `BQ-022`, `TQ-027`); retention of the creator id (`BQ-029`, open); create screen (`BQ-016`); limits, body size, idempotency, observability, browser tests (`TQ-028` to `TQ-032`); create-form error wording, client checks and frequency of use (`BQ-024` to `BQ-026`) |
| Divergence from framework guides (not KB) | no OpenTelemetry package, against the root `CLAUDE.md` Tech Stack row (`TQ-031`, `OD-042`); no end-to-end journey, against guide section 2 and `tests/CLAUDE.md` Gates (`TQ-032`, `OD-043`) |

### Impact

| Layer | Change | Skill |
|-------|--------|-------|
| Database | two columns, one constraint, one reviewed migration (R2) | `database`, `writing-postgresql-migrations` |
| API contract | `currency` in request and response (breaking for a client that omits it, `OD-024`); 403, 413, 429 on create | `creating-dtos-and-validation`, `backend`, `creating-application-services` |
| Configuration | `Orders:MaxCreateRequestBytes`; JSON console logging | `creating-configuration-options`, `implementing-observability` |
| Angular | currency in `models.ts` and the list (R2); create client and form (R4) | `creating-angular-api-clients`, `frontend`, `evaluating-usability`, `verifying-cross-file-coupling` |
| Infrastructure | none (no deployment target) | none |
| Tests | new and amended tests, see S3 risks | `writing-integration-tests`, `creating-xunit-tests`, `writing-angular-tests` |
| Docs | `INDEX.md`, this file, `src/Api/CLAUDE.md` (R2, R3), the `VS-004` spec (R2, R3), the close-out drift list under Scope | none |

`security-engineer` applies to R2 and R3 (auth, personal data, API limits) and to R4 (client handling of the name).

## S2 Scope

See Scope, Acceptance criteria and Working assumptions above.

## S2b UX

Defined 2026-11-29 by the `ux-usability-specialist` (`evaluating-usability` define pass) under the owner's in-session delegation; the owner can revisit it. No mockup. It reuses the patterns of the built screen and of the `VS-004` S2b section. Its clarifications and UX criteria are folded into criteria 32 and 51-65.

### User, task and layout

| Item | Value |
|------|-------|
| User and frequency | internal staff (`BQ-015`, `BQ-021`), occasionally to several times a day, mostly desktop, usable at 320 px (UXB-1, `BQ-026`) |
| Task | record a draft order (name, currency, total) and see it in the list: type three values, press Enter |
| Cost of error | a wrong currency or total on a draft; a duplicate draft after an unknown outcome (`OD-041`) |
| Layout | inline on the one page, no modal or router: `h1`, then the **New order** section, then the filters, results, table and paging as built. A new order lands at the top of page 1 (`OD-010`) |
| Section | `<section aria-labelledby="new-order-heading">`, `h2 id="new-order-heading"` `New order`, bordered box on `--color-surface`, `margin-block-end: var(--space-4)` |
| Form | `<form aria-labelledby="new-order-heading">`, no `action`, `method` or `required` attribute; grid as the filters, `repeat(auto-fit, minmax(13rem, 1fr))`, action row spanning all columns |
| Ids | every id prefixed `new-` (`new-customerName`, `new-currency`, `new-totalAmount`, plus `-hint` and `-error`), because the search form owns `customerName` |
| Component | `OrderCreateComponent`, above `<app-orders>` (UXB-3); wiring under [Design](#design) |

### Fields

All fields have `spellcheck="false"`, `autocomplete="off"` and `aria-required="true"`. Above them: `All fields are required.` (hint).

| Field (in order) | Control | Specific | Hint |
|------------------|---------|----------|------|
| Customer name | `input type="text"` | no `maxlength` (the server trims, then checks, `TQ-027`) | none |
| Currency | `input type="text"`, no `datalist` or `select` | `autocapitalize="characters"`; no `maxlength`, `placeholder`, `text-transform` or value (`BQ-017`) | `The 3-letter ISO 4217 code, in capital letters.` |
| Total | `input type="text" inputmode="decimal"`, not `type="number"` (no wheel or locale changes; testable in jsdom) | sent as `Number(total.trim())` | `Use a point for decimals, such as 1250.00. No commas or currency sign.` |

The client does not trim or upper-case the name or currency.

### Client checks (`BQ-025`)

On submit only; any failure sends nothing. Name length and NUL, currency shape and the total range are left to the server.

| Check | Message next to the field |
|-------|---------------------------|
| name blank after trim | `Enter the customer name.` |
| currency blank after trim | `Enter the currency code.` |
| total blank | `Enter the total.` |
| trimmed total not `^\d+(\.\d{1,2})?$` (so the number is never rounded silently, `BC-005`) | `Enter the total as a number with up to 2 decimals, such as 1250.00.` |

### Microcopy

| Element | Text |
|---------|------|
| Heading; button | `New order`; `Create order` |
| Submitting (status) | `Creating order...` |
| Success (status) | `Order created as a draft: {customerName}, {currency} {total}.` from the response body, `{currency} {total}` as in the list |
| Filter sentence (added to Success and Unknown outcome when a filter is applied) | `Filters are applied, so the list may not show it. Clear filters to see all orders.` |
| Client or field errors summary (alert) | `The order was not created. Fix the marked fields and try again.` |
| 400 per field | the server's message as text, never the input (`BQ-024`) |
| 400 without field keys | `The order was not created.` then the server's `errors` messages, one paragraph each |
| 401 | `You are not signed in, so the order cannot be created.` |
| 403 | `You do not have permission to create orders.` |
| 413 | `The order was not created because the entries are too long. Shorten the customer name and try again.` |
| 429 | `The order was not created. Too many requests were made. Wait {N} seconds, then try again.` (`1 second`; without a readable `Retry-After`, `Wait a moment`), as the list words it |
| Other 4xx | `The order was not created.` |
| Unknown outcome | `It is not known whether the order was created. Check the list before you try again, so it is not created twice.` |

No `Try again` button in the form: Create order is the only way to send (`TQ-030`).

### State matrix

| State | Fields | List | Focus; announced by |
|-------|--------|------|---------------------|
| Idle (first render) | empty | unchanged | not moved; nothing |
| Client invalid | kept; invalid ones `aria-invalid` | unchanged | first invalid field; form alert and field message |
| Submitting | kept, `readonly`; button `aria-disabled="true"` | unchanged | not moved; form status |
| Success | all cleared | requested again: page 1, applied filters; the "not applied yet" hint stays; supersedes a request in flight (`VS-004` criterion 14) | form Customer name; form status |
| Success, list reload fails | cleared | its own error state and Try again | as Success; form status stays, list alert |
| 400 field | kept | unchanged | first invalid field; form alert and field message |
| 400 other | kept | unchanged | not moved; form alert |
| 401, 403, 413, 429, other 4xx | kept | unchanged | not moved; form alert |
| Unknown outcome | kept | requested again as in Success | not moved; form alert |

Messages and `aria-invalid` clear when the next submit starts; the success text stays until then.

[Added 2026-12-15, `BQ-030`; scope corrected 2026-12-15] If the list was showing a field-level 400 or an incomplete-date error when the refresh after Success or Unknown outcome starts, the refresh clears the list's alert and field marks (an exception to `VS-004` UXA-5 for a refresh started by the create form only). The "not applied yet" hint for an incomplete date works as follows. `refresh()` sets the private signal `incompleteDateKept` when a date input reports `validity.badInput` at that moment, whether or not an error was showing; an incomplete date with no refresh shows no hint. The hint then shows while the flag is set and a date input still reports `badInput`, besides the usual rule (typed filters differ from the applied ones). It stays across Next, Previous, Go to page 1 and Try again, because they do not apply the date. It ends when the date is completed and searched, on Clear filters, or when the half-typed date is emptied and the input loses focus (the `(blur)` handler `recheckIncompleteDate()` on both date inputs; Chromium fires no input event when a half-typed date is emptied by keyboard). Completing the date without searching leaves the hint visible, because the typed filter then differs from the applied one. The full statement for the list is in the `VS-004` spec, State model (R3).

### Focus, keyboard, ARIA, responsive

| Rule | Detail |
|------|--------|
| Tab order and submit | Customer name, Currency, Total, Create order, then the search screen; Enter in any field or the button submits; one in-flight guard covers both; no modal, custom widget or shortcut |
| Live regions | the form owns one `<p role="status">` and one `<div role="alert">` under the action row, rendered from first paint, never inside `@if`; the list keeps its own pair |
| Invalid field | `aria-invalid="true"`; `aria-describedby` is the hint id (if any) plus `new-<key>-error` |
| Output and privacy | interpolation only, never `innerHTML`; `BQ-023`; never render or log an `HttpErrorResponse` (`frontend/CLAUDE.md`) |
| Narrow screens | below about 28rem one column and a full-width button; no horizontal page scroll; existing tokens and 2.75rem control height, no new token |

### Currency in the list (R2, ships before R4)

The Total cell shows `{currency}`, U+00A0 and the amount in the existing `1.2-2` `en-US` format. No `CurrencyPipe` or `Intl` currency style: they change fraction digits per code, while `BC-005` fixes two and `ZZZ` is storable (`OD-038`). The header stays `Total`.

### Working decisions and limits of the pass

| Item | Detail |
|------|--------|
| UXB-1 | frequency assumed, not recorded (`BQ-026`) |
| UXB-2 | field order Name, Currency, Total: matches the list cell, and the currency is chosen before the amount |
| UXB-3 | a separate component: nested in the list it would break that spec's helpers |
| UXB-4 | the list is refreshed after an unknown outcome too: it is a `GET`, not a retry |
| UXB-5 | fields `readonly` in flight, so the success clear cannot drop a later edit |
| Manual only (headless browser, mocked API, recorded in the R4 PR, `TQ-032`) | no horizontal scroll at 320 px; axe scan of each state; a real Enter key; phone keyboards; screen-reader announcement order of the two status regions; 200 % zoom. [Updated 2026-12-15: the axe scan, phone keyboards and screen readers were not run in R4; see "Manual browser check (R4)"] |
| Deferred | a name-length hint; a warning about unsaved typing on reload; highlighting the new row; clearing filters automatically after a create |
| Not reviewed | rendering, screen readers, real users, the R2 and R3 server message texts (not built) |

## S3 Design

Done by the `solution-architect` on 2026-11-29: see [Design](#design) and [Rungs](#rungs). The design handles each risk below: the existing-row behaviour is recorded in `TQ-033`; the test changes are in the Rungs test table; the body cap, test identity, concurrency limiter and OpenAPI rows are under Design; the deploy order is in the Ops row. Risks found by this analysis:

| Risk | Detail |
|------|--------|
| Existing tests break in R2 | `new CreateOrderRequest(...)` calls in `OrdersEndpointsTests`; `new Order` seeds in `OrdersSearchTests`; raw inserts in `OrderStatusMigrationTests` and the explicit `LoadMeasurementTests` lack `currency`. With an abort on existing rows, `Up_OpenAndPaidRows_AreMappedToDraftAndPaid` can no longer migrate to the latest version and must target `AlignOrderStatusesToBc001` |
| Local databases with orders | the migration stops on them (`TQ-033`) |
| Body cap in the test host | settled by P-4: `TestServer` cannot apply the framework part of the cap, so the declared-length middleware answers there and the chunked case runs under Kestrel (Probe outcomes, R3) |
| Test identity | `TestAuthHandler` always issues `NameIdentifier`; criteria 33 and 36 need `sub` only, no claim and long values |
| Concurrency limiter | the global limiter in `OrdersRateLimit` matches the list policy name only |
| OpenAPI | `OpenApi_InDevelopment_DocumentsTheOrdersResponseStatuses` lists 201 and 400 for `POST` |
| Deploy order | an old API instance or client without `currency` fails after the migration (`BQ-017`); single step, migrate first, then start the API (`TQ-033`; precedent for abort and order: `OD-007`) |

## S4 Dependencies

| Depends on | Type (hard/soft) | Status | Conflict with open PR? |
|------------|------------------|--------|------------------------|
| none | - | - | not checked (this analysis ran no git command) |

Follow-on: `VS-002` pickup must resolve order lines first (`BQ-019`). `VS-004` criterion 13 and WA-10 are clarified for the currency (revision log of that spec). R2 and R4 change the screen that `VS-004` R3 built.

## S5 Decisions and blockers

| Record | Type | Decider | Blocks which rung | Resolved? |
|--------|------|---------|-------------------|-----------|
| BQ-016 | BQ | product-owner | R4 | yes: create screen in this slice |
| BQ-017 | BQ | product-owner | R2 | yes: currency shape only (`OD-038`) |
| BQ-018 | BQ | privacy-owner | R2 | yes: `created_by`, 403 without a usable id |
| BQ-019 | BQ | product-owner | none | yes: lines deferred (`OD-039`) |
| BQ-020 | BQ | product-owner | none | yes: bounds as built |
| BQ-021 | BQ | product-owner | none | yes: any authenticated caller with a usable subject claim (`BQ-018`, `OD-040`); create-only rights attach at `orders-create` |
| BQ-022 | BQ | product-owner | none | yes: only NUL rejected |
| BQ-023 | BQ | privacy-owner | R4 | yes: `BQ-010` rule on the form |
| TQ-027 | TQ | tech-lead | R3 | yes: trim, then check |
| TQ-028 | TQ | tech-lead | R3 | yes: second policy, same values |
| TQ-029 | TQ | tech-lead | R3 | yes: option, default 8192, 413 |
| TQ-030 | TQ | tech-lead | R4 | yes: no idempotency (`OD-041`) |
| TQ-031 | TQ | tech-lead | R3 | yes: built-ins now, export deferred (`OD-042`) |
| TQ-032 | TQ | tech-lead | R4 | yes: no Playwright (`OD-043`) |
| TQ-033 | TQ | tech-lead | R2 | yes: the migration aborts while any row exists (recorded by S3) |
| BQ-024 | BQ | product-owner | none | yes: server text next to the field |
| BQ-025 | BQ | product-owner | none | yes: four client checks |
| BQ-026 | BQ | product-owner | none | yes: frequency assumption |
| BQ-027 | BQ | product-owner | none | yes: `BC-005` unchanged, code behind it |
| BQ-028 | BQ | product-owner | none | yes: 200 characters, as built |
| BQ-029 | BQ | privacy-owner | none (working assumption: kept as long as the order) | no: open; answer before the first deployment holding real data |
| TQ-034 | TQ | tech-lead | R3 | yes: the built limiter key collision is fixed in R3 (criterion 66) |
| TQ-035 | TQ | tech-lead | R2 | yes: a subject id containing U+0000 is unusable, 403, no fallback (recorded during R2) |
| TQ-036 | TQ | tech-lead | none (working assumption: the rule applies to tests; new test code avoids `!`) | no: open, non-blocking; the 9 existing lines (10 uses) in `tests/` wait for the answer |
| TQ-049 | TQ | tech-lead | none (working assumption: `PartitionKey` stays as built, `OD-026`) | no: open, non-blocking; raised by the security review of R3 on 2026-12-15 |
| TQ-050 | TQ | tech-lead | none (working assumption: per-process counting stays) | no: open, non-blocking; raised by the security review of R3 on 2026-12-15; decide with the deployment target |
| BQ-030 | BQ | product-owner | none (raised in the R4 review) | yes: option 1, answered 2026-12-15 under the owner's in-session delegation: the refresh clears the alert, the "not applied yet" hint stays visible, also for an incomplete date (exception to `VS-004` UXA-5 for that refresh only) |

Accepted risks for the owner to see (all expire 2027-05-29): `OD-038` non-existent currency code; `OD-039` caller-entered total; `OD-040` any authenticated caller with a usable subject claim creates; `OD-041` duplicate drafts; `OD-042` no export or alarms; `OD-043` no browser journey.

### Unverified behaviour, settled by the first test of its rung

P-5, P-6 and P-9 were settled in R2 and P-1 to P-4, P-7 and P-8 in R3 (see Probe outcomes below; P-6 and P-9 have commands under Probe requests). The Expected column is what was expected before the probe; the outcomes are below.

| Id | Behaviour to observe | Expected | Concerns |
|----|----------------------|----------|----------|
| P-1 | `POST /api/orders` with raw body `{"customerName":"\ud800","totalAmount":1,"currency":"EUR"}` | unknown; record the status | the P-1 section above |
| P-2 | create, then get by id, compare the `createdAt` text | unknown; equal or differing precision | criterion 3 |
| P-3 | `POST` without `customerName`, and with `null` | 400 keyed `customerName` | criterion 11 |
| P-4 | a body over the size limit, sent through `WebApplicationFactory` with `TestServer`, then with `UseKestrel()` | unknown under `TestServer`; 413 under Kestrel; no row stored | criteria 44, 45 |
| P-5 | raw inserts of `eur`, `ÉUR`, `EU` and `EUR` into the migrated `char(3)` column with `ck_order_currency` | the first three refused, `EUR` accepted | criterion 30 |
| P-6 | the scaffolded `AddOrderCurrencyAndCreator` and its SQL | the scaffold has `defaultValue: ""` (removed in review); the reviewed SQL has the `DO` block first and `ADD COLUMN ... NOT NULL` without `DEFAULT` | criterion 37 |
| P-7 | names of the built-in instrument and tags seen by a `MeterListener` for a 429 and a 500 | `Microsoft.AspNetCore.Hosting`, `http.server.request.duration`, `http.route`, `http.response.status_code` | criterion 50 |
| P-8 | an oversize chunked create (no `Content-Length`) in the Testing environment under Kestrel: status and body | 413, with or without a problem body (a bare 413 is accepted for case (1), `TQ-029`); no row stored | criterion 44 |
| P-9 | the explicit `LoadMeasurementTests` after the R2 seed change (command under Probe requests) | passes | R2 amended tests |

### Probe requests

| Command | Expected | Confirms |
|---------|----------|----------|
| `python3 scripts/kb/check_chunks.py` | no error, no new warning | records and cited ids |
| `python3 scripts/kb/check_chunks.py --against origin/main` (after a fetch; also per sibling branch) | no id collision | new record ids |
| `python3 scripts/framework_lint.py` | no error | `INDEX.md` edit |
| `dotnet ef migrations add AddOrderCurrencyAndCreator --project src/Infrastructure --startup-project src/Api`, then `dotnet ef migrations script AlignOrderStatusesToBc001 AddOrderCurrencyAndCreator --project src/Infrastructure --startup-project src/Api` (R2) | as P-6 | the R2 migration review |
| `QUORUM_LOAD_ROWS=1000 QUORUM_LOAD_REPS=1 QUORUM_LOAD_ROUNDS=1 QUORUM_LOAD_POOL_SIZES=10 QUORUM_LOAD_USERS=1 dotnet test --project tests/Api.IntegrationTests/Api.IntegrationTests.csproj --explicit only --filter-class "*LoadMeasurementTests"` (P-9, R2) | passes | the amended seed `INSERT` |

### Probe outcomes (R2, recorded 2026-11-30)

P-5 is covered by the named test. The P-6 and P-9 outcomes, and the pickup comparison with `ae1e267` in the Pickup delta log, are as reported by the main session; documentation-curator did not rerun them.

| Id | Outcome |
|----|---------|
| P-5 | `eur`, `EU`, `E1R` and `ÉUR` are refused by `ck_order_currency`; `EUR` is accepted (`OrderCurrencyAndCreatorMigrationTests`) |
| P-6 | the scaffold had `defaultValue: ""` on both columns; it was removed. The reviewed SQL has the `DO` block first, then `ADD ... NOT NULL` with no `DEFAULT`, then the check. The `--idempotent` script was also applied twice to a throwaway `postgres:16-alpine` database with no error |
| P-9 | passed |

### Probe outcomes (R3, recorded 2026-12-01)

Each outcome is covered by the named tests under `tests/Api.IntegrationTests/`. documentation-curator confirmed that the tests exist; it did not run them.

| Id | Outcome |
|----|---------|
| P-1 | A lone surrogate (`"\ud800"`) in the name never gives a 5xx. In the Testing environment the answer is a bare 400 with an empty body (no `customerName` key), raised by the body binder before the handler. In Development it is a 400 `application/problem+json` with no exception text and no echo of the input. Raw invalid UTF-8 (`0xFF`) is also a 400 with nothing stored, and in Development a problem body with no exception text. A lone surrogate stores nothing either. Covered by `OD-016` (an unreadable body is a 400, not a 500). Tests: `OrdersEndpointsTests.Create_CustomerNameWithALoneSurrogate_ReturnsBadRequestAndStoresNothing`, `OrdersEndpointsTests.Create_BodyWithInvalidUtf8_ReturnsBadRequestAndStoresNothing`, `OrdersListParsingTests.BadHttpRequestMappingTests.Post_CustomerNameWithALoneSurrogate_InDevelopment_Returns400ProblemDetailsWithoutExceptionText` and `OrdersListParsingTests.BadHttpRequestMappingTests.Post_BodyWithInvalidUtf8_InDevelopment_Returns400ProblemDetailsWithoutExceptionText` |
| P-2 | The 201 body equals the later `GET`, including the `createdAt` text, because `OrdersService.CreateAsync` truncates the clock to whole microseconds (PostgreSQL precision). Tests: `OrdersEndpointsTests.Create_ResponseBody_EqualsGetById_IncludingTheCreatedAtText`, `OrdersEndpointsTests.Create_Timestamps_ComeFromTheClockAndAreEqual` |
| P-3 | A missing or `null` name is a 400 keyed only `customerName`. Test: `OrdersEndpointsTests.Create_NameMissingNullOrWhitespaceOnly_ReturnsValidationProblemKeyedCustomerName` |
| P-4 | Under `TestServer` the framework logs that the body size limit cannot be applied (no `IHttpMaxRequestBodySizeFeature`), and its client buffers content and always sets a `Content-Length`, so a chunked body cannot be sent in process; there the 413 comes from the declared-length middleware (`src/Api/Common/RequestBodyLimit.cs`). Under Kestrel a chunked oversize body gets 413 and nothing is stored. Tests are in `BodySizeLimitTests` (`Create_ContentWithNoComputedLength_UnderTestServer_IsAnsweredByTheDeclaredLengthCheckNotTheFramework`, `Create_ChunkedBodyOverTheCap_UnderKestrel_Returns413AndStoresNothing`) |
| P-7 | Meter `Microsoft.AspNetCore.Hosting`, histogram `http.server.request.duration`, tags `http.route` and `http.response.status_code`. Test: `ObservabilityTests.RefusedAndFailedRequests_AreCountedByTheBuiltInMeterWithRouteAndStatus` |
| P-8 | Under Kestrel in the Testing environment, a chunked oversize create gets a bare 413 with an empty body (accepted by `TQ-029`) and nothing is stored; a chunked body at half the cap is stored. Test: `BodySizeLimitTests.Create_ChunkedBodyOverTheCap_UnderKestrel_Returns413AndStoresNothing` |

### R3 accepted risks and limits

Recorded 2026-12-01 from the R3 review. None changes a criterion.

| Item | Limit | Where it is handled |
|------|-------|---------------------|
| (a) Criterion 49 holds at the shipped log levels | `Logging:LogLevel:Microsoft.AspNetCore` is `Warning` in `src/Api/appsettings.json`. Lowering it to `Information`, for example through an environment override, would log the request line with `?customerName=`. | Redaction belongs with the deployment-side work deferred under `OD-027` and `OD-042` (see Deferred) |
| (b) A lone-surrogate or invalid-UTF-8 name | Outside Development the answer is an unkeyed bare 400 | `OD-016` |
| (c) The chunked 413 | It is bare, with no problem body | `TQ-029` |
| (d) Mutation testing | Source: Stryker.NET 5.1.0, run by test-automator on 2026-12-01 with `--mutate` scoped to `src/Api/Features/Orders/OrdersRateLimit.cs` and `src/Api/Common/RequestBodyLimit.cs`. Of 20 mutants tested, 18 were killed and 0 survived. Mutants 168 and 169 are string mutations of `string.Empty` in the `Unlimited` partition constant of `OrdersRateLimit`, status Pending. They are equivalent: any constant that is not a policy name avoids the collision. The report is not committed (it exists only in the session scratchpad). | none needed |

### Manual browser check (R4, recorded 2026-12-15)

Headless Chromium 159, production build, mocked API, 2026-12-15. Covered: 320 px, 200 % zoom (as a 640 CSS px viewport), a real Enter key, Tab order, focus per state, accessibility-tree names and the privacy sinks. Not run: an axe scan (axe is not installed), screen readers and phone keyboards. The R4 PR holds the detail (`TQ-032`).

## Priority inputs

| Input | Score | Reason |
|-------|-------|--------|
| Value | 5 | creating and listing orders is the core capability |
| Urgency | 5 | later order and invoice work builds on it |
| Unblocks | 3 | `VS-002`, `VS-004`, `VS-005` wait on it |
| Effort | 3 | one migration, small API changes, one form; S3 confirms 3 (three code rungs, no new package or infrastructure) |

Priority (2*5 + 2*5 + 3) / 3 = 7.67, as in `INDEX.md`.

## Pickup delta log

| Date | Compared with | Result (unchanged / deltas) |
|------|---------------|-----------------------------|
| 2026-11-29 | `main` `8ca36e9` (first analysis) | n/a |
| 2026-11-30 | `main` `ae1e267` against the baseline `8ca36e9` (R2 pickup) | unchanged code: only the planning docs landed, no code delta |
| 2026-12-15 | `main` `4575b1a` (R3, recorded at the merge of `main` into the R3 branch, after R3 was built (commit `bd42963`), not at pickup) | deltas, none material: Immutable Rules reworded per pack (`OD-044`, `TQ-038`; effect: the wording of `TQ-036` is updated); skills renamed (`TQ-047`; the retired names in this spec stay, see `docs/slices/CLAUDE.md`); slice closure test and test-run rule added (`TQ-048`); `Microsoft.Bcl.Cryptography` pinned in `Directory.Packages.props`. No conflict; the merge changed no criterion and no source code of R3 |
| 2026-12-15 | `main` `4a232d6` (R4, recorded at the merge of `main` into the R4 branch, after R4 was built (commit `6a4874d`), not at pickup; the branch was cut from `main` `51d753d`) | deltas, none material: since the R3 pickup row (`4575b1a`), `main` gained R3 itself ([#30](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/30)), the index follow-up (#31) and records only (#32: `OD-047`, `TQ-051`; history lines on `OD-023` and `OD-032`). No conflict; no criterion changed. `BQ-030`, raised in the R4 review, is recorded in Grounding, Gaps, the state matrix and S5 |
