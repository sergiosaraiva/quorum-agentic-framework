---
name: optimizing-task-flow-and-layout
description: Minimises task cost, page switches, context loss and wasted screen space when defining or reviewing a screen or flow, in any frontend stack. Gives a per-task step table with a keystroke-level estimate for comparing options, a context-loss test, a pogo-stick test, a choice of where the next step lives (inline edit, expandable row, side column, side panel, modal, page) and space-use checks. Use when defining a flow or layout, reviewing a screen for clicks, page switches, lost context or unused width, or sizing a redesign before and after. Not the general heuristic review, states, microcopy or accessibility (evaluating-usability).
---

# Optimizing task flow and layout

Owner of the rules against extra clicks, page switches, lost context and unused width. Findings keep the `evaluating-usability` format and severity names; this skill adds checks and a mapping to that rubric (section 5), not a second one. Accessibility stays in `evaluating-usability` section 6 and applies to every pattern chosen here.

Numeric thresholds below are provisional defaults, not facts: no published validated figure exists for them. The adopter calibrates them on its own screens and records the result (a TQ or the slice spec). A finding resting on one says "provisional threshold". Sources and what each supports: [`reference/sources.md`](reference/sources.md).

## 1. Task cost (TF-1)

Per primary task of the persona, list the happy path as a step table:

| # | Step | Kind | Control acted on | Needs from earlier steps (still visible?) |
|---|------|------|------------------|-------------------------------------------|
| 1 | Select an order | in-place | Row of the orders table | - |
| 2 | Open its invoice | page switch | "Open invoice" link | Order and amount (no: context loss) |

| Kind | Meaning |
|------|---------|
| in-place | Same page, nothing covered |
| overlay | A modal dialog, drawer or popover covers part of the view |
| page switch | A route change, or the main content replaced |
| context loss | A step whose "needs" are no longer visible |

Report totals: steps, page switches, overlays, context losses, and a keystroke-level estimate in seconds. There is no click cap: the "3 clicks" rule has no data behind it; cost per step, labels and load time matter more (`reference/sources.md`). Compare options on all totals.

Keystroke-level model, error-free expert time, for comparing options only: key 0.20 s, point 1.1 s, button press or release 0.1 s (a click is 0.2 s), hands between keyboard and mouse 0.4 s, mental preparation 1.35 s, plus only the waited system time. One mental step before each command-selecting point and each non-text keystroke. A redesign reports the same task before and after. A frequent task is repeated daily or per period, not yearly.

## 2. Flow checks

| Id | Check |
|----|-------|
| TF-1 | The step table exists for each primary task; define mode computes it, review mode derives it |
| TF-2 | Context-loss test: a step that needs a value shown earlier (selected row, entity, period, a figure being traced) opens beside the earlier view or repeats the value in its own header. Replacing the earlier view is a context loss |
| TF-3 | Pogo-stick test: a list whose rows users open one after another shows the detail beside the list, or carries the deciding columns itself |
| TF-4 | Depth: side-by-side levels follow the width (provisional: 3 at 1280 px or wider, 2 from 960 to 1280, 1 below); deeper opens as its own page with a breadcrumb and the parent's key values in its header |
| TF-5 | One overlay surface at a time, plus at most a confirmation; no dialog from a dialog. A modal only for blocking input, an irreversible confirmation or a critical warning; never for a frequent task, a multi-step flow, a large table or a decision needing data the modal hides |
| TF-6 | When the user reads or copies from the screen while working, the panel is non-modal or inline |
| TF-7 | Actions sit on the data: fewer than 3 row actions inline and labelled, else a visible overflow menu; bulk actions appear on selection; inline edit for frequent independent fields (Enter saves, Esc cancels); every shortcut or menu action also has a visible route |
| TF-8 | Tabs only when users never compare across them; a wizard only for a rare unfamiliar process; a multi-step panel has 2 to 3 steps at most |
| TF-9 | A link or button names the destination object and scope ("Open invoice"), not "More" or "Details" |
| TF-10 | Every reachable view, an open panel included, has URL state (ids and non-personal values only, never personal data); Back restores selection and scroll; closing returns focus to the trigger |
| TF-11 | A hub page that only lists links adds a page switch to every task below it: justify it or offer direct entry |

A finding's `category` names the heuristic and the rule id, for example `recognition over recall (TF-2)`.

## 3. Where the next step lives

Choose the lightest pattern that keeps what the step needs in view: inline edit, expandable row, side column, resizable pane, inline panel, side panel, modal, full page, tabs. Fit and misfit per pattern, and the side panel's limits: [`reference/patterns.md`](reference/patterns.md).

## 4. Space-use checks

Viewports (provisional): a laptop size such as 1366x768 for "visible without scrolling" and a full-HD desktop size for space use. The checks and their provisional numbers: [`reference/space-use.md`](reference/space-use.md). Cramming is not the fix: breaking proximity grouping or line length trades one defect for another.

## 5. Severity

Maps onto the `evaluating-usability` rubric (Blocker, Major, Minor, Note) and the `ux-usability-specialist` severity table.

| Finding | Severity |
|---------|----------|
| Context loss (TF-2, TF-3) on the primary path of a frequent task | Major: the task completes through a slow detour |
| The same on a rare task or off the primary path | Minor |
| Avoidable page switch or overlay (TF-4 to TF-6, TF-8, TF-11) | Minor |
| Other flow checks (TF-7, TF-9, TF-10) | Minor; Note when cosmetic |
| Any space-use check | Minor at most; Note when cosmetic |

No finding of this skill is a Blocker; a lost value that an action depends on (a wrong action becomes likely) is rated under `evaluating-usability` section 7, not here. A finding resting only on a screenshot is Minor at most. Only Major blocks (`_SHARED-PATTERNS.md`, "What blocks").

## 6. Define mode

Give the section 1 totals per flow; justify each page switch or overlay or replace it with a lighter pattern; state per screen what sits side by side at the two viewports; apply TF-2 first.

## Common mistakes

| Mistake | Fix |
|---------|-----|
| Counting clicks against a fixed cap | Report the section 1 totals |
| A modal for a frequent task or for a form needing the data behind it | Side panel, side column or inline panel |
| Treating the thresholds as design rules | They are provisional review guidance |

## Related skills

`evaluating-usability` (finding format, heuristics, rubric, accessibility); `frontend-angular` (implementation rules).
