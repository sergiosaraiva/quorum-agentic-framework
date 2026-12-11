---
chunk_id: QF-033
title: Which skills each Quorum agent uses
topics: [agents, skills]
links: [QF-005, QF-006, QF-007, QF-008, QF-019, QF-027]
sources: [".claude/skills/SKILL-INDEX.md", ".claude/agents/code-engineer.md", ".claude/agents/test-automator.md", ".claude/skills/routing-to-skills/SKILL.md"]
---
The skill index `.claude/skills/SKILL-INDEX.md` has a "Used by" column that names the agents expected to load each of the 41 skills. Skills with no stage-specific user are loaded by the main session.

| Agent | Skills |
|-------|--------|
| requirements-analyst | `planning-vertical-slices`, `recording-decisions` |
| solution-architect | `planning-vertical-slices`, `implementing-vertical-slice-features`, `implementing-caching-strategies` |
| ux-usability-specialist | `frontend-angular`, `evaluating-usability`, `optimizing-task-flow-and-layout` |
| code-engineer | the build skills below, `implementing-vertical-slice-features`, `running-local-ai-review`; `running-screen-spikes` for a spike |
| quality-guardian | `backend-dotnet`, `database-dotnet`, `writing-migrations-dotnet`; `pr-review` through CI |
| regression-detective | `detecting-regressions`, `verifying-cross-file-coupling`; `pr-review` through CI |
| test-automator | `writing-unit-tests-dotnet`, `writing-integration-tests-dotnet`, `writing-component-tests-angular`, `writing-playwright-e2e-tests`, `running-mutation-tests-dotnet`, `load-and-performance-testing`, `tuning-postgresql-queries`, `scaling-performance-test-data` |
| documentation-curator | `updating-internal-docs`, `updating-external-docs`, `writing-kb-chunks`, `maintaining-agent-framework` |
| documentation-reviewer | `reviewing-documentation`, `reviewing-kb-chunks`, `verifying-cross-file-coupling` |
| security-engineer | `backend-dotnet`, `creating-dtos-and-validation-dotnet`, `creating-configuration-options`, `implementing-observability`, `database-dotnet`, `writing-migrations-dotnet`, `deploying-the-application`, `implementing-infrastructure-as-code`, `frontend-angular` |
| infrastructure-engineer | `deploying-the-application`, `implementing-infrastructure-as-code`, `creating-configuration-options`, `implementing-observability`, `managing-application-lifecycle` |
| prompt-engineer | `writing-world-class-prompts` |

`recording-decisions` is used by all agents and `routing-to-skills` by the main session or any agent.

code-engineer picks a skill by the role of the file it edits, resolved through the project's chosen stack packs (the Stack row of the root `CLAUDE.md`; each pack's folders are on the `Paths:` line of its `SKILL-INDEX.md` section). An endpoint uses `backend-<backend pack>`; a DTO or validator uses `creating-dtos-and-validation-<backend pack>`; an application service uses `creating-application-services-<backend pack>`; an entity or ORM configuration uses `database-<backend pack>`; a migration uses `writing-migrations-<backend pack>`; a frontend component, store or API client uses `frontend-<frontend pack>`, `managing-state-<frontend pack>` or `creating-api-clients-<frontend pack>`; options classes and `appsettings*.json` use `creating-configuration-options`; a whole feature uses `implementing-vertical-slice-features`; a Dockerfile, workflow or infrastructure file uses `deploying-the-application` and `implementing-infrastructure-as-code`, with infrastructure handed to infrastructure-engineer.
