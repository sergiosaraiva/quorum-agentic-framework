# Record or decide

Detail for `recording-decisions` ("Record or decide" row). Question it answers: a choice came up while working; does it become an `open` record or a default stated where the work lives? The record kinds, deciders and statuses are in the skill; this file adds the test and the closing rules.

## Contents

1. Never defaulted (checked first)
2. The three-part test
3. A default: where it lives
4. Confirmation is a History line
5. One answer closing other records
6. Supersession sweep

## 1. Never defaulted (checked first)

This list overrides the test below. An item on it is never settled by taking the conventional option. Record it (BQ or TQ with the `decider`, status `open`), or, when it is the user's and blocks the work, ask it in the batched round (root `CLAUDE.md` Working Style). Unblocked work continues.

| Never defaulted |
|-----------------|
| Security, access or permissions (who may see or change what, authentication, token handling) |
| Personal data: what is kept, for how long, what is logged or put in a URL |
| An irreversible or outward-facing action (data deletion, a destructive migration, a message sent, a deployment to a shared environment) |
| Business behaviour on which the Business KB and the spec conflict, or on which both are silent |
| A decision that belongs to another role (the item is recorded with that `decider`, not decided by the asker) |
| A visible difference from a screen inventory the owner approved (placement, flow, fields, order, wording; `running-screen-spikes`) |
| An accepted risk (an `OD` with `accepted_risk`, `expires` and the owner's name) |

Fail closed: when unsure whether an item is on the list, treat it as on it.

## 2. The three-part test

A choice becomes an `open` record only if all three hold.

| Part | Question |
|------|----------|
| (a) Options | Are there at least two realistic options? |
| (b) Consequence | Would a wrong choice change user-visible behaviour, a calculated figure, the data kept, permissions or tenancy, a primary task flow or an Immutable Rule; or, for a technical choice, a public contract (API or DTO), the data-model structure, a new dependency or infrastructure resource, or an irreversible schema or data change? |
| (c) Unsettled | Is the choice still unsettled: no decided or answered record, KB chunk, slice spec, Design Principle or earlier answer settles it? |

A label, order, default view, count or layout that an existing screen or the design implies is not a decision: take it and state it in one line.

## 3. A default: where it lives

A choice that fails the test is a decision taken, not a question. Write it where the work lives and move on:

| Place | Use |
|-------|-----|
| The slice spec or readiness analysis | A scope or design default inside a slice |
| The PR description (`Alignment check`) | A default taken while building |
| A reviewer or agent output | The `assumptions` or disposition line |

State the default in one line, with the option taken. Nothing is filed as a question that only needs a reader to object. If the owner objects later, the answer becomes a record then (`recording-decisions` "Record every answer").

## 4. Confirmation is a History line

A request to confirm or restate a decided record adds a dated line under its `## History`; it is never a new record. Widening or changing what was decided is a new record, and the old one is closed with "Superseded by <id>".

## 5. One answer closing other records

An answer can settle other open records with the same root cause. List them in the same pass and name them to the person who answered. Close another record only when both hold:

- its `decider` role is the same as the answerer's role;
- the answer covers every part of that record.

Close it by setting its status to `answered` or `decided`, with an `## Answer` (or `## Decision` for an `OD`) section naming the settling record (the lint fails without the section) and a dated History line. A record whose decider is another role, or that is only partly answered, is not closed: add a History line naming the missing part and leave it `open`. Never write that a person decided what they did not answer. A record on the never-defaulted list is closed only by the role that owns it. A true duplicate is `closed` with "Superseded by <id>".

## 6. Supersession sweep

When recording a decision, or adding or changing a framework rule (a skill, lane, gate or process step), search for earlier items on the same topic or whose premise the new one removes or narrows.

| Step | Action |
|------|--------|
| 1 | Search the Q&A KB with the topic and synonyms; `grep` the governing framework files and the slice specs the change touches |
| 2 | A record whose premise the new decision changes or narrows gets a dated History line pointing to the new record (for a framework rule, the file and heading). Other hits are listed in the new record. The sweep itself never supersedes or edits a decision |
| 3 | An open record waiting on the new record's decider takes the new answer in its own record, never a duplicate. Any other open hit keeps its status and only gets the pointer |
| 4 | None found: write "no overlap found, searched: <terms>" in the record or the PR description |

Never silently overwrite earlier text. The canonical statement of a rule stays in one place; other copies become pointers.
