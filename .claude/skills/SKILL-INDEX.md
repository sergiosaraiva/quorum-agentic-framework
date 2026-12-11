# Skill index

The only catalogue of skills. Each row: purpose and the agents that use it. `main` = the main session or any agent that needs it. See [README.md](README.md) for what a skill is. A project keeps one backend pack and one frontend pack (OD-044, TQ-037, TQ-047); every skill in a pack section ends in `-<pack id>`. The shared groups hold the skills outside any pack; where a shared skill has stack code, it lives in `reference/<pack>.md` inside that skill; other shared skills label their stack examples inline (TQ-047). To resolve `<backend pack>` and `<frontend pack>` and map a role to a skill, use `routing-to-skills`.

## Pack: dotnet (backend)

Paths: `src/`, `tests/`. Verify: `dotnet build Quorum.slnx && dotnet test --solution Quorum.slnx && dotnet format Quorum.slnx --verify-no-changes`

| Skill | Purpose | Used by |
|-------|---------|---------|
| backend-dotnet | Minimal API endpoints with authorization, error handling, DTO/service integration | code-engineer, quality-guardian, security-engineer |
| creating-application-services-dotnet | DI-registered services with correct lifetimes; interfaces only at real seams | code-engineer |
| creating-dtos-and-validation-dotnet | Request/response record DTOs with FluentValidation or DataAnnotations | code-engineer, security-engineer |
| creating-cli-tools-dotnet | System.CommandLine admin and CI tools (check "When NOT to build" first) | code-engineer |
| database-dotnet | EF Core entity and configuration conventions for PostgreSQL, tenancy wiring | code-engineer, quality-guardian, security-engineer |
| writing-migrations-dotnet | Generate, review, apply EF Core migrations safely (additive first) | code-engineer, quality-guardian, security-engineer |
| writing-unit-tests-dotnet | xUnit v3 unit tests with built-in Assert, AAA | test-automator |
| writing-integration-tests-dotnet | WebApplicationFactory plus Testcontainers PostgreSQL | test-automator |
| running-mutation-tests-dotnet | Stryker.NET gate on hot-path logic | test-automator |

## Pack: angular (frontend)

Paths: `frontend/`. Verify: `(cd frontend && npm ci && npm run build && npm test)`

| Skill | Purpose | Used by |
|-------|---------|---------|
| frontend-angular | Standalone Angular components, signals, OnPush, strict TypeScript, explicit states | code-engineer, ux-usability-specialist, security-engineer |
| managing-state-angular | Shared state with signal stores, computed, effects | code-engineer |
| creating-api-clients-angular | Typed HttpClient services and central error handling | code-engineer |
| writing-component-tests-angular | Vitest and TestBed component and service tests | test-automator |

## Backend

| Skill | Purpose | Used by |
|-------|---------|---------|
| creating-configuration-options | Typed configuration validated at startup; no hard-coded values | code-engineer, infrastructure-engineer, security-engineer |
| implementing-caching-strategies | Caching only for a measured need; tenant-safe keys, explicit expiry and invalidation | code-engineer, solution-architect |
| implementing-observability | Structured logs, metrics, traces (OpenTelemetry, JSON logs), alerts | code-engineer, infrastructure-engineer, security-engineer |
| managing-application-lifecycle | Host startup/shutdown, background services, health checks, draining | code-engineer, infrastructure-engineer |

## Data

| Skill | Purpose | Used by |
|-------|---------|---------|
| tuning-postgresql-queries | Measure queries on a lab database, read plans, accept changes with evidence | test-automator |
| scaling-performance-test-data | Build and verify scaled lab datasets for performance work | test-automator |

## Delivery and infrastructure

| Skill | Purpose | Used by |
|-------|---------|---------|
| deploying-the-application | Container image, CI stages, migrate step, deploy by digest, rollback, base images (per pack in `reference/<pack>.md`) | infrastructure-engineer, code-engineer, security-engineer |
| implementing-infrastructure-as-code | Every infrastructure resource as reviewed code in the recorded IaC tool | infrastructure-engineer, security-engineer |

## Frontend

| Skill | Purpose | Used by |
|-------|---------|---------|
| evaluating-usability | Task-scoped walkthrough, heuristics, states, microcopy, UX acceptance criteria | ux-usability-specialist |
| optimizing-task-flow-and-layout | Step table and keystroke-level estimate, context loss, where the next step lives, space-use checks | ux-usability-specialist |

## Testing and quality

| Skill | Purpose | Used by |
|-------|---------|---------|
| writing-playwright-e2e-tests | End-to-end browser journeys with role-based locators (any frontend) | test-automator |
| load-and-performance-testing | k6 load, stress, smoke with threshold gates against any HTTP API | test-automator |
| detecting-regressions | Regression taxonomy: contract drift, sibling parity, config coupling, silent swallowing | regression-detective |
| verifying-cross-file-coupling | Backend DTO to frontend type, ORM to SQL, typed configuration to deployment configuration, pins, formula duplication | regression-detective, documentation-reviewer |

## Documentation and knowledge

| Skill | Purpose | Used by |
|-------|---------|---------|
| reviewing-documentation | Grounding, completeness, correctness review of a doc (read-only) | documentation-reviewer |
| updating-internal-docs | Terse style for CLAUDE.md, agent and skill bodies | documentation-curator |
| updating-external-docs | Natural-language style for READMEs, guides, release notes | documentation-curator |
| writing-kb-chunks | Style rules for embedding-retrieved KB chunks | documentation-curator |
| reviewing-kb-chunks | Read-only critic pass for KB chunks | documentation-reviewer |
| recording-decisions | Recall before asking; record BQ, TQ, OD in the Q&A KB; flag is not ask | all agents, requirements-analyst |
| writing-world-class-prompts | Refine a rough request into a structured prompt | prompt-engineer |

## Planning, process and framework

| Skill | Purpose | Used by |
|-------|---------|---------|
| implementing-vertical-slice-features | Build one feature end to end in the right file order | code-engineer, solution-architect |
| planning-vertical-slices | Plan as slices: ids, dependencies, readiness, priority, rungs, INDEX | requirements-analyst, solution-architect |
| running-screen-spikes | Throwaway screen spike (Spike lane): hygiene, invented data, behaviour-inventory hand-off to the slice spec | main, code-engineer |
| running-local-ai-review | Required local AI review before push (no API key, capped rounds; with the in-session pair it is the gate) | main, code-engineer |
| pr-review | Rules for the GitHub review and the local review prompts: tiers, comment format, round cap, escalation (never auto-triggered) | quality-guardian, regression-detective (via CI) |
| maintaining-agent-framework | `scripts/framework_lint.py`, size budgets, freshness, evaluating framework changes | documentation-curator, main |
| routing-to-skills | Map a task, role or path to the right skills; resolves pack skills from the Stack row | main, any agent |
