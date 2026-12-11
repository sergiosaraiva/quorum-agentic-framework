---
name: maintaining-agent-framework
description: Keeps agents, skills and CLAUDE.md files healthy - lint frontmatter, keep file sizes bounded, run freshness checks for drifted counts and dead paths, and evaluate whether an agent or skill change actually improves behaviour. Use when an agent or skill gave wrong or outdated guidance, a framework fact drifted, files outgrew their size budgets, or a skill or agent change needs evaluating. Not for product code or product docs.
---

# Maintaining the agent framework

Framework = `.claude/agents/**`, `.claude/skills/**`, every `CLAUDE.md`. It decays in repeated ways: counts and paths drift, rules get copied into several files, files outgrow budgets, and a miss found by CI review was one local reviewers should have caught.

## 1. Lint (free, run first)

| Check | Rule |
|-------|------|
| Frontmatter parses | Valid YAML between `---` markers |
| Skill | `name` equals folder name; `description` present, at most 1024 characters, states "Use when..." |
| Agent | `name` equals filename; `description`, `tools` (never `Agent` or `AskUserQuestion`; an entry outside the known tool vocabulary and `mcp__*` warns, the legacy name `Task` is an error), `model` (`opus`, `sonnet` or `haiku`), `permissionMode` from the allowed list |
| Keys | A frontmatter key outside the agent or skill key list warns (probably a typo) |
| Support files | A `.md` inside a skill folder (including `reference/<pack>.md`, never required by the lint) above 16 KB warns; a `.md` in an `agents/` subfolder warns (not loaded as an agent) |
| Deletions | `--staged` judges staged deletions too (deleting a skill folder must update the index) |
| Catalogue | Every skill folder appears in `.claude/skills/SKILL-INDEX.md` and vice versa |
| Packs | Each `## Pack: <id> (<tier>)` section of the index lists exactly the `*-<id>` skill folders; each section opens with a `Paths: ... Verify: ...` line (the first non-blank line after the heading starts with `Paths:` and contains `Verify:`); a heading starting with "pack" or "packs" in any other shape is an error; the valid tiers are `backend` and `frontend`; safety net: a skill folder ending in a known pack id with no well-formed pack section is an error (known ids: parsed sections plus `RETIRED_SKILLS` suffixes, today dotnet and angular; a new pack's skill with no section passes until then) |
| Retired names | No name in `RETIRED_SKILLS` (`scripts/framework_lint.py`) reappears under `.claude/agents/` or `.claude/skills/`; on a future rename, extend that map. Limits: the plain words backend, database and frontend are caught only as skill references (`` `x` skill``, "the x skill", `skills/x/` paths, `skills:` frontmatter, SKILL-INDEX first column); a bare backticked plain word, the plural forms "x skills" and "skills `x`", and a path with no trailing slash are not caught, so grep after a rename; the stack-neutral exemptions apply only to unbackticked wording: "pack's backend" plus "skill", and "backend" plus "skill of the ..." where the tail must reach the word "pack" within three words (spelled split here so this row passes the lint) |
| Shared rules | Never Invent rule 7 and "What blocks" live only in `agents/_SHARED-PATTERNS.md` (scan scope: `.claude/**/*.md`). Outside it: no copy of the rule 7 CLI command or of its branch bullets; every line saying "KB unreachable" says "rule 7", and every agent with KB MCP tools has such a line; two outdated blocking phrasings (a confidence-based one and a table header; the lint prints them) are banned; a line that says "block" (whole word) and names three or more of the five blocking statuses must name "What blocks". Agents in `NO_BASH_AGENTS` (`requirements-analyst`, `solution-architect`, `prompt-engineer`) list no `Bash` and have a Bash-free row in Common Tool Permissions; other agents with KB MCP tools list `Bash`; rule 7 names only agents that have a file. Limits of this check: [`reference/script-checks.md`](reference/script-checks.md) |

Run `python3 scripts/framework_lint.py` (stdlib only; `--root` selects the framework folder, default `.claude`, falling back to `claude-staging` with a notice while the template is not yet installed). The pre-commit hook `.claude/hooks/pre-commit-framework-check.sh` runs the full lint (`--root`) on a temp copy of the staged index, so partial staging and staged deletions are judged as committed. The lint also errors on a `skills:` entry with no folder and on a `CLAUDE.md` missing from the root map, and warns on a backticked repo path that does not exist; forbidden strings stay a manual check (section 3). Detail, `scripts/check_preservation.py` and `scripts/check_line_cites.py`: [`reference/script-checks.md`](reference/script-checks.md). KB lint is separate: `python3 scripts/kb/check_chunks.py`; KB tooling tests: `python3 -m unittest discover -s scripts/kb/tests`.

## 2. Size budgets

| File | Budget |
|------|--------|
| Agent body (incl. `_SHARED-PATTERNS.md`) | at most 16 KB; the lint warns above |
| SKILL.md | at most 7 KB; move detail to `reference/` only when needed; stack code of a shared skill goes in `reference/<pack>.md` |
| CLAUDE.md | about 12 KB root (not lint-checked), smaller in sub-folders |

Over budget: cut repetition, replace prose with tables, move examples to `reference/`. A rule lives in one file; others point to it. Compaction must not drop rules, ids or paths: run `scripts/check_preservation.py` and diff. Fewer repeated agent and test runs: [`reference/run-economy.md`](reference/run-economy.md).

## 3. Freshness check

| Drift | How to detect |
|-------|---------------|
| Counts (agents, skills) | Compare stated numbers with `ls` |
| Paths | Lint warns on a missing backticked repo path; check by hand any skill-relative `reference/` path and any path outside the repo roots |
| Agent skills | Linted (error) |
| Forbidden terms | Grep for project-specific or private strings not allowed in the template (not linted) |
| Versions | Compare stack versions in CLAUDE.md with project files |
| Duplicate rules | Grep a distinctive phrase; keep one owner |
| Stale agent names | Grep for names not in the roster |

## 4. Evaluate a change

A skill or agent change is good only if behaviour improves.

| Step | Action |
|------|--------|
| 1 | Write 3-5 realistic prompts, including one the skill should not trigger on |
| 2 | Run before and after in fresh sessions |
| 3 | Check: triggered when it should (description quality), output followed the rules, no new false triggers |
| 4 | For reviewer agents, replay a known-defect diff and confirm it is flagged with file + anchor evidence |
| 5 | Keep the change only if after is better; otherwise revert |

## 5. Reporting and changing

- Record a wrong-guidance incident as a TQ (`recording-decisions`): the agent or skill, the prompt, the bad output.
- Framework edits go through `documentation-curator`, then `quality-guardian` || `regression-detective`, then `documentation-reviewer`. The author never approves its own change.
- Add a skill only when a pattern has repeated about 3 times; split a skill past ~300 lines or two patterns.
