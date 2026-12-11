# Run economy

Owner of the rules that cut duplicate agent and test runs. Same safeguards, fewer repeated runs. Never waived: the Pre-Push Branch Gate (scope and order, `_SHARED-PATTERNS.md`), the Alignment Gate, the Immutable Rules, the review cap of 5 (OD-031) and the CI test run.

## Contents

1. One review per head
2. Batched writer runs
3. Tests by stage
4. Session hygiene
5. Look up one record, not whole files
6. Parallel writers and worktrees

## 1. One review per head

| Situation | Do |
|-----------|----|
| A post-fix re-run of the reviewers uses the gate's scope (whole branch diff plus the alignment result) on the current head | It is the gate run. Never run both on the same head |
| A re-run narrower than the gate | Allowed in addition, never instead; the gate still runs once on the final head |
| An AI-review round with several findings | Apply every fix of the round first, then run the gate once on the resulting head, then push |
| A fix made because of a gate finding | One gate on the new head; the caps in `_SHARED-PATTERNS.md` (Loop-Back Rule) apply unchanged |

## 2. Batched writer runs

One writer run per review stage, carrying every finding of that stage: all findings of one reviewer round, or of the pair's round, go to the producing agent together. Never one run per finding or per reviewer. For framework docs the pair's blocking findings are fixed and the pair re-run before `documentation-reviewer` runs; batching never moves a reviewer earlier.

| Finding kind | How the session passes it |
|--------------|---------------------------|
| States the exact replacement (wording, path, number) | Listed as mechanical: apply as given, no re-derivation |
| Needs judgement | Listed with the finding text; the writer decides |

The reviewers still re-run after the batch. The cap counts rounds, not findings. A subagent never re-invokes another: the calling session does (Subagent Limits in `_SHARED-PATTERNS.md`).

## 3. Tests by stage

Rule confirmed by the owner in TQ-048, with a condition: the full suite passes on the exact commit being pushed.

| When | Run |
|------|-----|
| Per increment | The build, the format check and the tests that cover the changed files or the behaviour added (backend and frontend, by the `Verify:` line of each chosen pack in `SKILL-INDEX.md`, narrowed to the affected tests). A change to shared test setup, auth, middleware, a database context or a build-wide input (package versions, SDK or compiler settings, lint config) affects every test that uses it |
| Before the first push, and again after any later change to code, tests, scripts or configuration | The full suite of every chosen pack (a test in one pack may read the other's files, for example `OrdersFrontendParityTests` in the dotnet pack), as step 1 of "Order" in `running-local-ai-review`. It passes on the commit being pushed: only commits that change no code, test, script or configuration may follow the last full run without a new one. The gate re-runs when it requires it |
| In CI | The full suite on every PR; a fix for a CI failure follows the row above: the full suite passes locally on the commit being pushed |

A test that needs a container or other external service follows the pack's own rule (`writing-integration-tests-<backend pack>`, role table in `routing-to-skills`; today `writing-integration-tests-dotnet`); this file does not change it. The reported result is real command output, never "tests pass" (Anti-Hallucination Rules).

## 4. Session hygiene

- One task per session (one PR, or one stacked set). After a merge, start a new session.
- Hand off by summary, not by carrying a long context: the decisions made with their record ids, the open items, the next step.
- Waiting on CI or a review: do not poll in a foreground loop; check at a natural boundary.

## 5. Look up one record, not whole files

| Need | Do |
|------|----|
| A decision or question | Search the Q&A KB and `get` the one record (`recording-decisions`); with no MCP, `_SHARED-PATTERNS.md` Never Invent rule 7 |
| A business rule | `search` the Business KB, then `chunk` the hit |
| One section of a large file | `grep` for the heading or id, then Read with `offset` and `limit` |

Read a whole file only when the task is the file itself (restructuring it, a refresh).

## 6. Parallel writers and worktrees

Reason: a writer can stall silently (a write denied or hanging) and the session may not notice.

| Rule | Detail |
|------|--------|
| Disjoint files | Writers running in parallel in one checkout own disjoint files. Two writers on one file is serial work |
| Separate worktrees | Parallel writers on overlapping areas each get a worktree: a sibling folder of the main checkout, never inside another worktree and never under any `.claude/` folder |
| First write | The first write in a new worktree is the task's first real edit, not a probe file. The session hands over the next increment only after that write returned |
| A denied or hanging write | Stop and report it; never retry the same folder or work around it with Bash |
| Small increments | One increment per writer run; the session commits each returned increment locally before the next (a writer commits or pushes only when the session asks) |
| Stall check | A background writer whose output has not changed for 15 minutes (a starting default; tune it) is stalled: stop it, fix the cause (location, permission), then relaunch elsewhere. Say work has started only after the agent is launched, never as an intention |
