# Slice Implementation Guide

How a vertical slice goes from idea to merged code. Generic; adapt the numbers to your team.

## 1. What a slice is

A slice is one user-visible capability built end to end: entity, migration, service, endpoint, Angular client, component and tests. It is small enough to merge in a few days and has an id `VS-nnn`. Status lives only in [`INDEX.md`](INDEX.md).

## 2. Rungs

Each slice is built as a ladder of small PRs. A rung is independently mergeable and leaves the product working.

| Rung | Content | Gate |
|------|---------|------|
| R0 | spec and readiness analysis merged (docs only) | slice `Ready` |
| R1 | entity, configuration, migration | migration reviewed |
| R2 | service and endpoints with unit and integration tests | tests green |
| R3 | Angular client and component with loading, error, empty, data states | frontend tests green |
| R4 | end-to-end journey, observability, docs | slice `Done` |

Fewer rungs are fine for a small slice; never skip the order of dependencies. R0 to R4 are the default ladder. A slice whose increments are not layers (example: VS-004 R1 date and name filters, R2 status filter) defines its own ladder in the `Rungs` table of its spec; the INDEX `Rung` column and PR titles then use that ladder, and the spec says so.

## 3. Branching model

| Branch | Purpose |
|--------|---------|
| `main` | releases only; protected |
| `integration` (optional) | where slice PRs land; promoted to `main` by a release PR |
| `feature/VS-nnn-<name>` | one rung per branch; the base is the integration branch |
| stacked rung | a rung that depends on an unmerged rung targets the parent branch; after the parent squash-merges, rebase and retarget. The required local review gate still uses `--base origin/main` for a stacked rung (a parent base is fine only without `--require`, TQ-022) |

Rules: one rung per PR; the PR title starts with the slice id and rung (`VS-001 R2: orders service and endpoints`); merge only when the local AI review loop (and the GitHub loop, if `AI_REVIEW_ENABLED` is `true`) is clean and threads are resolved.

## 4. Readiness analysis (steps S1..S5)

Done by `requirements-analyst` then `solution-architect`, recorded with [`templates/readiness-analysis.md`](templates/readiness-analysis.md) and appended to the slice spec (not a separate file).

| Step | Question | Output |
|------|----------|--------|
| S1 Ground | what does the business KB say; what do prior decisions say | cited chunk and record ids, gaps listed |
| S2 Scope | what is in, what is out, what is deferred | acceptance criteria, one per behaviour |
| S2b UX (UI slices) | does a design exist | flows and states, or a `ux-usability-specialist` define pass |
| S3 Design | simplest design, data model delta, API contract, risks | rungs and files per rung, written once in the spec's `Design` and `Rungs` sections; the analysis links to them |
| S4 Dependencies | hard and soft dependencies, conflicts with open PRs | `Depends on` column, graph updated |
| S5 Decide | open BQ/TQ records and which rung each blocks | each recorded with a decider; `Ready` (or `Ready for <rung>`) per `docs/slices/CLAUDE.md`, rule "Readiness before build" |

### 4b. Status triggers

| Move | Trigger |
|------|---------|
| `Proposed -> Analysed` | the readiness analysis is written (S1..S5) with every gap recorded |
| `Analysed -> Ready` | zero open blockers (`docs/slices/CLAUDE.md`, rule "Readiness before build"), per rung when the analysis says so |
| `Ready -> In progress` | the first code PR of the slice carries the INDEX update; a docs-only R0 PR does not move it |
| `In progress -> Done` | the last rung is merged and the definition of done (section 7) holds (a criterion may be carried or waived, TQ-048), and no blocking item remains in the closure test (which adds to section 7, never replaces it) |
| back to `Analysed` | a material delta in the pickup check (section 6) |
| any -> `Blocked` (OD-022) | work cannot continue; the INDEX Readiness cell names the blocking record or slice; the slice returns to its earlier status when that is resolved |

### 4c. Splitting a slice

Confirmed in OD-022. Split when one increment cannot ship until something else does, or the slice outgrows a few days. Take the next `VS-nnn` for the new part, never reuse the old id. In the INDEX, give the new row its own scores and a hard dependency edge from the part it waits on, and add the edge to the Mermaid graph (a rung-only dependency is written `R2 also VS-nnn` in the `Depends on` column, with a dotted edge). The original slice keeps the rungs that can ship alone; its spec says which rung moved and links the new spec, and the new spec links back. Record the split in both revision logs and in the INDEX log; move the open blockers to the slice that now owns the work.

## 5. Priority scoring

```
priority = (2*Value + 2*Urgency + Unblocks) / Effort
```

All inputs are integers 1-5 (Unblocks 0-5). Value: business benefit. Urgency: cost of delay. Unblocks: how many other slices wait on it. Effort: relative size. The slice with the highest priority among `Ready` slices whose hard dependencies are `Done` is picked first; ties go to the one that unblocks more.

## 6. Pickup delta check

Before starting a slice (or a rung) that was analysed earlier, compare the analysis baseline commit with `HEAD`:

1. `git log <baseline>..HEAD --oneline -- <paths the slice touches>`.
2. Check open and merged PRs for the same slice id or files (sibling sessions may have built it).
3. Re-read the KB chunks and records it cites; a changed chunk reopens the affected criteria.
4. Record the result in the readiness analysis revision log: `unchanged` or a list of deltas. A material delta moves the slice back to `Analysed`.

## 7. Definition of done

| Item | Check |
|------|-------|
| Behaviour | every acceptance criterion has a test that fails without the change, or is carried or waived (closure test below, TQ-048) |
| Grounding | behaviour cites KB chunk or record ids; no open blockers |
| Review | quality-guardian and regression-detective clean; local AI review clean (or capped and human-reviewed); findings dispositioned |
| Tests | unit and integration green; Angular tests green for UI |
| Migration | reviewed, additive or with an approved rollout |
| Docs | docs and CLAUDE.md updated; `INDEX.md` row updated |
| Auth | every endpoint has an explicit auth decision |
| Observability | structured logs and a metric or alarm where the slice adds a failure mode |
| CI | build, tests and format green; AI review green if the GitHub review is enabled (a skipped review is not a review) |

### Closing a slice (closure test)

At the last rung, and whenever every rung of the slice is merged, list every remaining item of the slice and class it. Only a blocking item keeps the slice from `Done`. The closure test adds to the definition of done above and never replaces it. It is not the readiness blocker of `docs/slices/CLAUDE.md` ("Readiness before build"), which governs starting work.

| Class | Meaning |
|-------|---------|
| Blocking | An item on the closed list below |
| Carried | A named slice that is not `Done` owns finishing it. This is the only carrier: an `OD` alone is never a carrier. A carry is valid only when the same PR adds the item to the receiving slice's acceptance criteria, with a link back to the source slice |
| Waived | An owner `OD` (never for an Immutable Rule or a mandatory gate, see CL-6) names the criterion or definition-of-done row and says the slice may be `Done` without it. Not blocking while that `OD` is `decided` and not expired; listed with the `OD` id; not carried to another slice. An accepted risk to merge a rung without a test is not such a waiver, and a criterion deferred to a later, still planned rung of the same slice keeps the slice open |
| Optional | The item needs no owner: polish or a nice-to-have that was never an acceptance criterion; or scope the spec lists as deferred under a decided record and that was never an acceptance criterion of the slice (it stays listed with its record id). Moving an existing acceptance criterion to Deferred is a scope change and needs an `OD` (OD-022) |

The closed list of what blocks. Nothing else blocks, except the two cases in the rules below (an item the product owner reclassifies as blocking, and a Done condition set by a decided record):

| Id | Blocking item |
|----|---------------|
| CL-1 | A test of this slice fails on the integration branch (fix the code, or correct the test if the test is wrong) |
| CL-2 | An acceptance criterion of this slice has no passing test, no carrier and no waiver |
| CL-3 | Something this slice's shipped code consumes from another slice is not merged and has no stand-in with a named owner (the shipped code would not work) |
| CL-4 | A control protecting security, access, permissions, personal data or data integrity is missing, bypassed or untested (a migration not reviewed, an endpoint without an explicit auth decision) |
| CL-5 | An open record on the never-defaulted list (`recording-decisions`, `reference/record-or-decide.md`) whose answer could change behaviour this slice already ships, unless it is non-blocking by the OD-022 definition used for readiness (an open record with a recorded working assumption) |
| CL-6 | Any applicable row of the definition-of-done table above is unmet and no `OD` waives it. No table row as such is carried; a criterion of the Behaviour row may be carried or waived (TQ-048). No `OD` waives an Immutable Rule (root `CLAUDE.md`) or a mandatory gate: the Auth row (an explicit auth decision per endpoint), the Migration row (review of every migration), the Grounding row (the grounding rule, never waived in any lane), the Review row (the review pair, the local AI review and "What blocks" in `_SHARED-PATTERNS.md`) and the CI row are never waived, carried or optional |

Rules of the test:

- An item that touches security, access, personal data or data integrity is class CL-4 unless shown not to. A criterion that proves such a control is never carried, and an item touching such a control is never optional. An accepted risk under OD-022 stays possible (Waived, if its `OD` meets the wording above), but never for an item that breaks an Immutable Rule or a mandatory gate.
- Nothing is carried twice. A proof already carried once to a later slice is blocking there if still unproven at that slice's close.
- A later rung of the same slice is not a carrier: until it is built, the slice is not `Done` (example: VS-004, criteria deferred to a browser rung).
- The product owner may reclassify any item as blocking, which reopens the slice with the reason recorded. A decided record that makes something a Done condition is blocking.
- Carrying never decides a record: an open BQ/TQ stays open with its `decider`; the test only sets its effect on this slice's `Done`.
- Carried, waived and optional items are visible: each is a row in the closing slice's spec section "Carried items" (item, class, owner slice or `OD` for a carried or waived item, its record id or "none" for an optional one, and the link to the receiving criterion for a carried item), and the `INDEX.md` Readiness cell names how many remain. The slice that finishes the item removes its row.

Close-out edits are docs only: deviations recorded in the spec, the "Carried items" rows and the `INDEX.md` row (status lives only there). They ride in the slice's last code PR (counted in it) or in one separate docs-only close-out PR.

## 8. PR checklist

- [ ] PR title starts with `VS-nnn Rn:`
- [ ] Alignment check filled in (KB chunk ids, record ids, slice id)
- [ ] `INDEX.md` status and rung updated
- [ ] Commit body has the `AI:` metadata line
- [ ] Local AI review run (`scripts/ai_review_local.py --require`), findings addressed
- [ ] No secrets, no hard-coded environment values
- [ ] Migration reviewed (if any)
- [ ] Tests added for every behaviour change
