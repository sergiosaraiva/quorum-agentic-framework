---
name: routing-to-skills
description: Meta-skill that maps a task to the skills that apply. Use when an agent or user is unsure which skill covers a task, the task spans several skills, or a file path should be matched to the skill that owns it. Resolves roles (endpoint, DTO, entity, component, test) to the skills of the project's chosen packs. Reads SKILL-INDEX.md and returns ranked recommendations; it does not run the skills.
---

# Routing to skills

On-demand router. It recommends; the caller reads the skill and decides.

## Workflow

1. State the task in one line and list the files involved.
2. Read `.claude/skills/SKILL-INDEX.md` (the only catalogue).
3. Match by role first (table below), by path against the per-pack path tables in `reference/<pack>.md`, then by topic or task keywords.
4. Resolve the pack (next section), then confirm each candidate exists (Glob `.claude/skills/<name>/SKILL.md`).
5. Return 1-3 skills ranked, one-line reason each; the caller then reads the top one in full.

## Resolve the pack

- `<backend pack>` and `<frontend pack>`: the ids named in the root CLAUDE.md "Stack" row (today `dotnet` backend, `angular` frontend; OD-044, TQ-037). A skill name is `<base>-<pack id>`.
- Folders and verify command: the `Paths:` / `Verify:` line that opens the pack's `## Pack: <id>` section in `.claude/skills/SKILL-INDEX.md`. Match a file path against those folders to pick the tier.
- Pack-specific detail of a shared skill (for example `creating-configuration-options`): its `reference/<pack>.md`.
- Path globs to skills, per pack: `reference/dotnet.md`, `reference/angular.md` in this skill.

## Role to skill

| Role | Skill |
|------|-------|
| HTTP endpoint, route group, API errors | `backend-<backend pack>` |
| Request/response DTO, validation | `creating-dtos-and-validation-<backend pack>` |
| Application service, DI, typed clients | `creating-application-services-<backend pack>` |
| Entity, ORM configuration, data access | `database-<backend pack>` |
| Schema migration | `writing-migrations-<backend pack>` |
| Backend unit test | `writing-unit-tests-<backend pack>` |
| Backend integration test | `writing-integration-tests-<backend pack>` |
| Mutation test | `running-mutation-tests-<backend pack>` |
| CLI tool (dotnet only today) | `creating-cli-tools-<backend pack>` |
| Component or page | `frontend-<frontend pack>` |
| Shared frontend state | `managing-state-<frontend pack>` |
| Frontend API client | `creating-api-clients-<frontend pack>` |
| Component test | `writing-component-tests-<frontend pack>` |

## Topic or path (no pack)

| Path or topic | Skill |
|---------------|-------|
| Typed configuration, settings | `creating-configuration-options` |
| Slow query, plans | `tuning-postgresql-queries`, `scaling-performance-test-data` |
| End-to-end browser tests (the frontend pack's e2e folder), Playwright | `writing-playwright-e2e-tests` |
| Load tests | `load-and-performance-testing` |
| `.github/workflows/**`, Dockerfile | `deploying-the-application`, `implementing-infrastructure-as-code` |
| Logging, metrics, tracing | `implementing-observability` |
| Hosting, health checks, shutdown | `managing-application-lifecycle` |
| Caching | `implementing-caching-strategies` |
| `kb/chunks/**` | `writing-kb-chunks`, `reviewing-kb-chunks` |
| `questions/records/**` | `recording-decisions` |
| `docs/slices/**` | `planning-vertical-slices` |
| `.claude/**` | `maintaining-agent-framework` |
| README, guides | `updating-external-docs`; CLAUDE.md: `updating-internal-docs` |

## Task keywords

| Task | Skill |
|------|-------|
| New feature end to end | `implementing-vertical-slice-features` |
| Plan or order work | `planning-vertical-slices` |
| Before asking or assuming | `recording-decisions` |
| Review a diff for drift | `detecting-regressions`, `verifying-cross-file-coupling` |
| Review docs | `reviewing-documentation` |
| Screen usability | `evaluating-usability` |
| Clicks, page switches, lost context, unused width | `optimizing-task-flow-and-layout` |
| Owner asks for a spike | `running-screen-spikes` |
| Rough prompt | `writing-world-class-prompts` |
| Before push | `running-local-ai-review` |
| Review a PR | `pr-review` (slash command only) |

## Rules

- Qualitative fit, not a computed score. Strong match: use it. Several plausible: read their descriptions and pick the narrowest. None: say so; do not force a skill.
- A skill with `disable-model-invocation: true` runs only when the user types it.
- Several skills apply: order them data -> service -> endpoint -> client -> UI -> tests -> docs.
- If a row names an agent instead of a skill, recommend the agent.
- Never invent a skill name; only names in `SKILL-INDEX.md` (a role row resolves to a name that exists only when the chosen pack has that skill).
