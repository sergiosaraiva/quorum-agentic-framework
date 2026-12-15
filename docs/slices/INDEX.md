# Slice Index

The single status table for vertical slices. Example rows below use the invented "Acme Orders" domain; replace them with your own. Process: [`IMPLEMENTATION-GUIDE.md`](IMPLEMENTATION-GUIDE.md). Rules: [`CLAUDE.md`](CLAUDE.md).

## 1. Status

Status values: `Proposed`, `Analysed`, `Ready`, `In progress`, `Done`, `Blocked`. Priority score formula: see the guide, section 5 (higher is picked first).

| Id | Slice | Depends on (hard) | Value | Urgency | Unblocks | Effort | Priority | Readiness | Status | Rung | PR |
|----|-------|-------------------|:-----:|:-------:|:--------:|:------:|:--------:|-----------|--------|------|----|
| VS-001 | Orders: create and list (example) | none | 5 | 5 | 3 | 3 | 7.67 | All rungs merged (R1 to R4); 18 items remain, none carried or waived: 9 optional and 9 open, non-blocking ([Carried items](VS-001-orders-create-and-list.md#carried-items); [spec](VS-001-orders-create-and-list.md)) | Done | R4 | n/a (example) (R1), [#23](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/23) (R2), [#30](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/30) (R3), [#33](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/33) (R4) |
| VS-002 | Invoices: generate from order (example) | VS-001 | 4 | 3 | 2 | 3 | 5.33 | Analysed (TQ-001 answered, OD-014) | Analysed | - | - |
| VS-003 | Refunds: partial refund (example) | VS-002 | 3 | 2 | 1 | 5 | 2.20 | Analysed (BQ-001 answered, OD-009) | Analysed | - | - |
| VS-004 | Order search and filters (example) | VS-001; R2 also VS-005 | 3 | 2 | 0 | 3 | 3.33 | R1, R2, R3 merged (#5, #9, #20; R3 under the OD-035 waiver); not Done: criteria deferred to a browser rung (OD-036) | In progress | R3 | [#5](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/5) (R1), [#9](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/9) (R2), [#20](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/20) (R3) |
| VS-005 | Orders: align statuses to BC-001 lifecycle (example) | VS-001 | 3 | 3 | 1 | 2 | 6.50 | Ready ([analysis](VS-005-order-status-alignment.md); OD-007; VS-001 waiver OD-008; BQ-009 answered, OD-013) | In progress | R1 | [#9](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/9) (merged with VS-004 R2) |

Columns: Value, Urgency, Unblocks and Effort are 1-5 scores (Unblocks may be 0); Priority is computed, not guessed; Rung is the last rung merged (see the guide, section 2). In the example, VS-001 is `Done` with R1 to R4 merged (the R1 PR is shown as `n/a (example)`, never a number that could match a real PR; R2 to R4 link real PRs); real rows link a real PR. Mermaid classes follow the Status column (`framework_lint` checks it): `Proposed`, `Analysed` and `Ready` use `proposed`, `In progress` uses `inprogress`, `Done` uses `done`, `Blocked` uses `blocked`.

## 2. Dependency graph

```mermaid
graph LR
  VS001["VS-001 Orders: create and list"] --> VS002["VS-002 Invoices"]
  VS002 --> VS003["VS-003 Refunds"]
  VS001 --> VS004["VS-004 Order search"]
  VS001 --> VS005["VS-005 Order status alignment"]
  VS005 -. R2 only .-> VS004
  classDef inprogress fill:#fff3cd,stroke:#a67c00;
  classDef proposed fill:#eef,stroke:#669;
  classDef done fill:#d4edda,stroke:#2e7d32;
  classDef blocked fill:#f8d7da,stroke:#a71d2a;
  class VS004,VS005 inprogress;
  class VS002,VS003 proposed;
  class VS001 done;
```

Edges point from a prerequisite to the slice that depends on it.

## 3. Open blockers

| Slice | Record | Decider | Summary |
|-------|--------|---------|---------|
| VS-004 | TQ-017 | tech-lead | Non-blocking: trigram index and minimum search-term length for the `customerName` search (status `open`, P2) |
| VS-001 | BQ-029 | privacy-owner | Non-blocking: retention of the creator subject id `created_by`; working assumption: kept as long as the order; answer before the first deployment holding real data (status `open`, P1) |
| VS-001 | TQ-036 | tech-lead | Non-blocking: whether Immutable Rule 4 (no uncommented `!`) applies to test projects; working assumption: it applies, new test code avoids `!`, the 9 existing lines (10 uses) wait for the answer (status `open`, P3) |
| VS-001 | TQ-049 | tech-lead | Non-blocking: whether the rate-limit partition treats a blank `NameIdentifier` as absent, as create authorization does (a blank value shares one limiter bucket between users; not a bypass; Low); working assumption: unchanged, as built (OD-026) (status `open`, P3) |
| VS-001 | TQ-050 | tech-lead | Non-blocking: whether per-process rate and concurrency limits are acceptable when the API runs several instances (a user's budget multiplies by the instance count); working assumption: per-process counting stays; decide with the deployment target (status `open`, P3) |
| VS-001 (framework) | TQ-052 | tech-lead | Non-blocking: which closure class applies to an open, non-blocking item that touches security, access, personal data or data integrity (raised by the closure audit of VS-001); working assumption: such items are listed in the spec's "Carried items" as "not blocking" and do not hold up `Done` (status `open`, P3) |

VS-001 (2026-12-15, closed): the slice is `Done`; BQ-029, TQ-036, TQ-049 and TQ-050 stay open and non-blocking, and the nine open, non-blocking items are listed in its "Carried items" section. VS-001 (2026-12-15): BQ-029, TQ-036, TQ-049 and TQ-050 are its open records, all non-blocking; TQ-049 and TQ-050 were raised by the security review of R3. VS-001 (2026-12-01): BQ-029 and TQ-036 are its open records, both non-blocking. VS-001 (2026-11-29): BQ-029 was its only open record. BQ-016 to BQ-028 and TQ-027 to TQ-034 are answered under the owner's in-session delegation; OD-038 to OD-043 are accepted risks (expire 2027-05-29), recorded under the delegation, owner's confirmation requested in the planning PR. TQ-035 (2026-11-30, a subject id containing U+0000 cannot create) is answered under the same delegation.

Answered 2026-11-28 on the owner's in-session delegation, so no VS-004 R3 row is open: BQ-011 (the R3 pickup waiver is OD-035, naming VS-004 and R3), BQ-010 (GET kept, the customer name held in memory only on the client; the OD-012 condition is met), BQ-012 (created time shown in UTC and labelled), TQ-023 (end state same origin, R3 builds under option 3), TQ-024 (no sign-in flow in R3, a 401 has its own state). The R3 UX pass (S2b) raised BQ-013 (incomplete date stops the search), BQ-014 (server text shown as is in R3) and BQ-015 (internal staff); all three are answered with option 1 the same day. The R3 design (S3) is done; R3 is Ready for R3. TQ-025 (Cache-Control no-store on /api/orders, built in R3) and TQ-026 (no token-failure reason in the 401 outside Development, split from TQ-025) are answered with option 1 under the same delegation. OD-036 accepts the risk of merging R3 without browser end-to-end tests (expires 2027-05-28). OD-037 accepts that the customer name is visible in client-side views of the API request URL (privacy owner, expires 2027-05-28; re-decide when client telemetry is added).

Decided, with the code follow-up done (2026-11-20, slice follow-up PR): OD-011 (named authorization policy for the orders endpoints), OD-016 (explicit parsing of `page` and `pageSize`, `BadHttpRequestException` mapped to 400), OD-018 (rate limiter and command timeout), OD-019 (camelCase error keys on POST), OD-020 (reject NUL in create). Raised by that PR's review and answered the same day: TQ-013 (rate-limit partition claim, OD-026), TQ-014 (where log redaction is enforced, OD-027), TQ-015 (query cost bounds, OD-025; code done: page cap, timeout default 10 s, 503 on a timeout with Retry-After, per-user concurrency limit, OD-029). TQ-016 (pool size and a load test at the largest page and table) is answered in OD-030 by a local 1M-row measurement: `Database:MaxPoolSize` default 20, `Orders:MaxPageNumber` default lowered from 10000 to 1000, trigram index threshold reached (open, non-blocking TQ-017: trigram index and minimum term length); the figures are re-measured on the deployment target before release. OD-013 adds the `cancelled` state to the code vocabulary only when a cancellation feature is built; the VS-005 migration keeps stopping on a cancelled row until then. OD-012 (with OD-027) and OD-017 are redaction and database-locale requirements for the deployment configuration, not yet implemented.

## 4. Revision log

| Date | Change | By |
|------|--------|----|
| 2026-01-01 | Template created with example rows | template |
| 2026-11-19 | VS-004 readiness analysis written ([`VS-004-order-search-and-filters.md`](VS-004-order-search-and-filters.md)); status Proposed -> Analysed; blockers BQ-003, BQ-004, TQ-003 recorded | requirements-analyst (trial) |
| 2026-11-19 | Owner answered BQ-003, BQ-004, TQ-003 (OD-002, OD-003, OD-004). VS-004 Analysed -> Ready for R1 (date range, customer name); R2 (status filter) depends on new slice VS-005 (status alignment, Proposed). VS-004 hard dependency on VS-001 still applies | requirements-analyst (trial) |
| 2026-11-19 | VS-004: BQ-007 answered (OD-005, UTC days); OD-006 grants a pickup exception so R1 may be built while VS-001 is still `In progress`. VS-004 status stays `Ready`: the guide moves it to `In progress` with the first R1 code PR | requirements-analyst (trial) |
| 2026-11-19 | VS-004 status Ready -> In progress: R1 (date-range and customer-name filters) implemented on branch `feat/pipeline-trial-slice`, pickup by OD-006; Rung stays `-` until R1 merges, PR link added once the PR exists | code-engineer (trial) |
| 2026-11-19 | VS-004: Mermaid class corrected (VS-004 moved to `inprogress`, it was still `proposed` after the status change); R1 review findings recorded as TQ-007, BQ-008, TQ-008, TQ-009 and a BQ-006 priority raise | requirements-analyst (trial) |
| 2026-11-20 | VS-005 readiness analysis written ([`VS-005-order-status-alignment.md`](VS-005-order-status-alignment.md)); TQ-010 and BQ-009 recorded (non-blocking); status Proposed -> In progress with the implementation on branch `feat/vs005-vs004-r2`; Rung and PR stay `-` until the PR exists and merges. The dependency on VS-001 (`In progress`) is open for the owner to confirm | code-engineer, requirements-analyst |
| 2026-11-20 | VS-004 R2 (status filter on the BC-001 states) implemented on the same branch, stacked on VS-005; VS-004 stays `In progress`; Rung stays `-` until R1 merges | code-engineer |
| 2026-11-20 | Owner decisions recorded: OD-007 answers TQ-010 (single-step migration, migrate first then start the API, lossy Down accepted, draft default); OD-008 waives the VS-001 dependency rule for VS-005 and VS-004 R2 only (cites OD-006). TQ-010 and the waiver rows removed from the blockers table; BQ-009 stays open and non-blocking. VS-004 R2 stays stacked on VS-005 and merges after it | code-engineer |
| 2026-11-20 | TQ-011 recorded (open, non-blocking, tech lead): input rules of the VS-004 R2 status filter, cited by criterion 9; added to the blockers table | code-engineer |
| 2026-11-20 | Slice follow-up code done for OD-011, OD-016, OD-018, OD-019, OD-020; TQ-013 to TQ-015 raised (open, non-blocking) | code-engineer |
| 2026-11-20 | TQ-013, TQ-014, TQ-015 answered as OD-026, OD-027, OD-025 (code for OD-025 done); E10 answered as OD-028; confirmations recorded in OD-012, OD-018, OD-023; OD-029 (concurrency limit, Retry-After) and TQ-016 (open, non-blocking) added | code-engineer, documentation-curator |
| 2026-11-20 | TQ-016 answered as OD-030 (local 1M-row load measurement; pool size 20, page cap 1000; TQ-017 raised for the trigram index, open and non-blocking) | code-engineer, documentation-curator |
| 2026-11-20 | Owner decisions recorded: BQ-001, BQ-005, BQ-006, BQ-008, BQ-009, TQ-001, TQ-004, TQ-005, TQ-006, TQ-007, TQ-008, TQ-009 and TQ-011 answered as OD-009 to OD-021; the process rules of the trial confirmed (OD-022); accepted risk for two allow-listed scripts (TQ-012, OD-023); no API version segment (OD-024). All rows removed from the Open blockers table; Readiness cells updated; BC-001 now lists a sixth state, `cancelled` | documentation-curator |
| 2026-11-26 | TQ-017 and TQ-018 listed in the Open blockers table as non-blocking (open records are listed per `docs/slices/CLAUDE.md`) | documentation-curator |
| 2026-11-27 | TQ-019, TQ-020 and TQ-021 (framework security questions, open, non-blocking) listed in the Open blockers table | documentation-curator |
| 2026-11-27 | TQ-022 (the `--require` review base for stacked and non-default integration branches, open, non-blocking) listed in the Open blockers table | documentation-curator |
| 2026-11-27 | TQ-018 to TQ-022 answered by the tech lead (TypedResults for Orders; `ai-review` environment for the key; OD-032 and OD-033 accepted risks, expiry 2027-05-27) and removed from the Open blockers table | documentation-curator |
| 2026-11-28 | VS-004 scope grows to the Angular frontend as rung R3 on the owner's instruction (OD-034); R3 readiness analysis appended to the spec (S1, S2, S4, S5; S2b and S3 pending; status stays In progress, R3 not Ready); BQ-010, BQ-011 (gates R3 pickup), BQ-012, TQ-023, TQ-024 recorded and listed in the Open blockers table | requirements-analyst |
| 2026-11-28 | Stale rows fixed: VS-004 Rung `-` -> R2 with PR links #5 (R1) and #9 (R2); VS-005 Rung `-` -> R1 with PR link #9 (PR numbers from the owner's instruction, not verified in the repository). VS-005 Status stays In progress: moving it to Done needs the definition of done checked | requirements-analyst |
| 2026-11-28 | VS-004 R3: BQ-010, BQ-011, BQ-012, TQ-023 and TQ-024 answered on the owner's in-session delegation (BQ-011 as OD-035, the R3 pickup waiver); the five rows removed from the Open blockers table; Readiness cell updated (R3: S2b and S3 pending, not Ready for R3); status stays In progress (readiness is per rung; R1 and R2 are merged) | documentation-curator |
| 2026-11-28 | VS-004 R3: S2b UX pass written into the spec and approved by the owner under the delegation; BQ-013, BQ-014, BQ-015 answered (option 1 each, none was listed as open); Readiness cell now "R3: S3 pending"; status stays In progress | documentation-curator |
| 2026-11-28 | VS-004 R3: S3 design written into the spec; Readiness cell now "R3: Ready for R3 (OD-035 waiver)"; no new BQ or TQ; status stays In progress (guide 4b: readiness is per rung, R1 and R2 are merged); Effort not changed (the design suggests 3) | solution-architect |
| 2026-11-28 | Review follow-up (DR-7, DR-8): VS-004 Readiness cell shortened to "R1, R2 merged (#5, #9); Ready for R3 (OD-035 waiver; S1-S5 done)"; Effort 2 -> 3 as the design suggests, so Priority (3*2 + 2*2 + 0) / 3 = 3.33 (was 5.00); TQ-025 (answered, option 1) and OD-036 (accepted risk, expires 2027-05-28) noted under Open blockers | documentation-curator |
| 2026-11-28 | Correction of the 2026-11-28 "Stale rows fixed" row: the PR numbers are verified, not only from the owner's instruction. Merge commit `9429e4d` is "Merge pull request #5" (VS-004 R1) and `51bffe5` is "Merge pull request #9" (VS-004 R2 with VS-005) | documentation-curator |
| 2026-11-28 | Review round 3: Open blockers note names `TQ-026` (split from `TQ-025`, the JWT error-detail setting) and the concrete `OD-036` mitigation (manual browser check recorded in the R3 PR) | main session (review round 3 fix) |
| 2026-11-28 | Record notes before the push: BQ-011 and BQ-014 note that R3 also carries the TQ-025 and TQ-026 hardening and a test-only parity check (OD-035); OD-036 mitigation narrowed to what a browser can reach today (no proxy, no token); TQ-026 notes the `IsDevelopment()` plan line; no status or readiness change | documentation-curator |
| 2026-11-28 | Local AI review round 1: OD-037 added (accepted risk, privacy owner, expires 2027-05-28: the customer name is visible in client-side views of the API request URL, from the BQ-010 addendum); OD-036 manual check narrowed to the `failed` state. Status and readiness unchanged | main session |
| 2026-11-28 | Local AI review round 2: the Open blockers note names OD-037; OD-036 and OD-037 Owner lines state that the delegation names no specific risk and that both risks are reported to the owner in the plan PR. Status and readiness unchanged | main session |
| 2026-11-29 | VS-004 R3 implemented (commit 4e436c5) and in review; Readiness cell updated; Rung stays R2 and the PR link is added in a follow-up once the PR number exists; status stays In progress | documentation-curator |
| 2026-11-29 | VS-004 R3 merged (#20): Rung R3, PR link added. Status stays In progress: the criteria deferred to a browser Playwright rung (OD-036) keep the definition of done (guide, section 7, Behaviour) open | main session |
| 2026-11-29 | VS-001 spec and readiness analysis written ([`VS-001-orders-create-and-list.md`](VS-001-orders-create-and-list.md), baseline `8ca36e9`; S2b and S3 pending) with its own ladder R1 to R4; BQ-016 to BQ-023, TQ-027 to TQ-032 answered and OD-038 to OD-043 recorded as accepted risks; Readiness cell updated; status stays In progress, Rung R1, Effort 3 and priority 7.67 unchanged. VS-004 criterion 13 and WA-10 clarified for the order currency | requirements-analyst |
| 2026-11-29 | VS-001: S2b and S3 written into the spec (create form as the sibling `OrderCreateComponent`); TQ-033 and BQ-024 to BQ-027 answered; Readiness cell now "Ready for R2, R3, R4 (S1-S5 done)"; status stays In progress, Rung R1 | requirements-analyst |
| 2026-11-29 | VS-001 planning docs review fixes: BQ-028 (name length, answered) and BQ-029 (creator id retention, open, non-blocking, added to Open blockers) recorded; TQ-029 answer clarified; readiness, status and Rung unchanged | requirements-analyst |
| 2026-11-29 | VS-001: TQ-034 (limiter partition-key defect in built code, answered: fixed in R3) recorded; OD-040 mitigation now names `orders-create`; readiness, status and Rung unchanged | requirements-analyst |
| 2026-11-30 | VS-001 R2 (currency and creator) in review; Readiness cell updated; TQ-035 (U+0000 in the subject id, answered) recorded; status stays In progress, Rung stays R1; the PR link is added once the PR number exists | documentation-curator |
| 2026-11-30 | VS-001 R2 merged ([#23](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/23), merge commit `dac2150`): Rung R1 -> R2; status stays In progress | session |
| 2026-12-01 | VS-001 R3 (create hardening and observability) in review; Readiness cell updated; TQ-036 (Immutable Rule 4 in tests, open, non-blocking) recorded and listed in the Open blockers table; status stays In progress, Rung stays R2; the PR link is added once the PR number exists | documentation-curator |
| 2026-12-15 | VS-001 R3: TQ-049 (rate-limit partition and a blank `NameIdentifier`) and TQ-050 (per-process rate limits with several instances), raised by the security review of R3, recorded (open, non-blocking) and listed in the Open blockers table; status, Rung, Readiness and PR unchanged | documentation-curator |
| 2026-12-15 | VS-001 R3 merged ([#30](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/30), merge commit `197480e`): Rung R2 -> R3; Readiness cell updated; status stays In progress (R4 is left) | session |
| 2026-12-15 | VS-001 R4 (Angular create-order form, commit `6a4874d`) in review; Readiness cell updated; BQ-030 (list refresh while a filter error shows, answered) recorded in the VS-001 and VS-004 specs; status stays In progress, Rung stays R3; the PR link is added once the PR number exists | documentation-curator |
| 2026-12-15 | VS-001 R4 merged ([#33](https://github.com/sergiosaraiva/quorum-agentic-framework/pull/33), merge commit `8bdda77`): Rung R3 -> R4; Readiness cell updated; status stays In progress until the close-out (closure test of the guide, section 7, and the drift list in the spec's Scope) | session |
| 2026-12-15 | VS-001 close-out: closure test done (guide, section 7); status In progress -> Done; Readiness cell names the 18 remaining items (none carried or waived, 9 optional, 9 open and non-blocking, listed under "Carried items" in the spec); Mermaid class `done`; the sentence under the status table corrected; TQ-052 (closure class for open, non-blocking items on a security, access, personal-data or data-integrity control; open, non-blocking) listed in the Open blockers table. VS-002 to VS-005 rows unchanged | documentation-curator |
