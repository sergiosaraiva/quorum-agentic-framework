---
name: running-screen-spikes
description: Runs a throwaway spike to explore a screen or layout as real frontend code, locally and without the agent pipeline, before the screen is defined and approved, then hands the approved behaviour to the slice spec. Use only when the owner explicitly asks for a spike, prototype mode or a throwaway screen prototype; Claude may suggest it once while the owner explores layouts, then waits. Not for code meant to merge (Iterate or Full lane in `_SHARED-PATTERNS.md`).
---

# Running screen spikes

Single owner of the Spike lane's working rules (the lane row is in `_SHARED-PATTERNS.md`). A spike is real frontend code written to learn what a screen should look like. It is safe because it never merges and never leaves the machine; the risk is a prototype becoming production code with no review or tests.

## Rules

| Topic | Rule |
|-------|------|
| Entry | The owner asks in their words ("spike", "prototype mode", "throwaway prototype"). While the owner explores layouts, Claude may suggest a spike once, then waits. Never enters on its own. The pipeline line says `spike lane (never merged)` |
| Branch and tree | `git status --porcelain` is empty before the branch is created (commit or stash other work first, or use a separate worktree outside `.claude/`). Work on a local branch `spike/<topic>` cut from the integration branch. Never push it, never open a PR for it, never merge, rebase or cherry-pick it into a branch that will be pushed. Commit spike work on the spike branch (Commit Metadata applies) and leave the tree clean, untracked files included, before switching to any other branch |
| Who writes | `code-engineer`. No approved design is needed |
| Skipped | `requirements-analyst`, `solution-architect`, the review pair, `ux-usability-specialist` review, `test-automator`, the documentation pair, the Pre-Push Branch Gate and the AI review. The Alignment Gate does not apply: a spike implements no specified behaviour. The session states the spike lane in `code-engineer`'s prompt, because that agent's file otherwise expects the gate, a design and green tests. A spike informs the define step (`evaluating-usability`); it does not replace it |
| Data | Invented demo data only (example: made-up orders). Never real, customer or production data, and never data copied from a real environment |
| Still holds | The Immutable Rules: no secrets, null safety on, no `any` without a comment, the frontend pack's component model, an explicit auth decision on any endpoint added. No migration applied anywhere but local development, no deployment. Run the frontend pack's build before showing the owner (`Verify:` line in `SKILL-INDEX.md`); tests are optional |
| Not reviewed | A spike is not reviewed for accessibility, states or tests. The rebuild covers them (`evaluating-usability`, WCAG 2.2 AA default) |
| Clean up | Only when the owner says so (the real screen merged, or the idea dropped) the branch is deleted. The permission settings deny `git branch -D`, so the owner runs it; the session only supplies the command `git branch -D spike/<topic>` |

## Hand-off after approval

A step after approval, never a gate during the spike: the spike stays fast and review-free. Cause: the owner spends time on a spike so the build has every behaviour it fixed; the spike branch never merges, so the inventory in the repository is what carries the behaviour forward. It runs at the end of the spike session and again when the owner accepts a later change to the spike.

| Step | Who | Rule |
|------|-----|------|
| 1 Inventory | `code-engineer`, returned to the session | A behaviour inventory from the spike code, stating the spike commit. One row and one id per behaviour: each column or field (type, editable, when locked and the reason text, default, options), control, state (loading, empty, error, read-only, edit), message and microcopy string, validation and refusal, ordering, keyboard and focus behaviour, and every item the owner asked for during the spike. A later accepted change updates the rows and the commit |
| 2 Record | `documentation-curator`, then `documentation-reviewer` | Writes the inventory into the slice spec as the section "Approved screen (the spike)" through the normal docs change and review, before any build rung of that screen starts. Columns: id, behaviour, status (`present`, `partial`, `missing`, `different by owner decision`, `unverified`), the rung that builds it, and for a `different by owner decision` row the `OD` id. A behaviour whose intent is unclear is a BQ with the product owner as `decider`, not a guess |
| 3 Rebuild | Full lane, fresh branch from the integration branch | The real screen is built through Full (a new screen is Full; the UX define step applies). The inventory is its reference: the build brief and the PR's `Alignment check` list which rows the rung covers, defers or differs on. The spike code is never copied in by merge; it is re-written |
| 4 Differences | The session | A difference from the inventory (placement, flow, fields, order, wording) needs an owner decision recorded as an `OD` before it ships. It is never an agent default (`recording-decisions`, `reference/record-or-decide.md`, "Never defaulted"). The review pair and `ux-usability-specialist` check the rebuild against the inventory like any other spec |

The inventory section is part of the slice spec, so slice status stays in `docs/slices/INDEX.md` only (`docs/slices/CLAUDE.md`).
