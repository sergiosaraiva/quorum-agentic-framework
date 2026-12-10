---
name: managing-application-lifecycle
description: Manages backend host startup and shutdown, background workers, health checks and graceful draining for container deployments on the adopter's chosen platform. Use when adding a background or hosted worker, health/readiness endpoints, deployment health checks, startup validation, or shutdown behaviour.
---

# Managing Application Lifecycle

Design Principles: `.claude/agents/_SHARED-PATTERNS.md`.

Pack specifics: read `reference/<pack>.md` for the chosen pack (root CLAUDE.md Stack row); today `dotnet` (and `angular`). Host APIs, the worker pattern and code live there.

## When NOT to Add Lifecycle Machinery

- No background worker for work a request, a migration step or an existing job already does. Add one only for recurring work that is idempotent in every replica. Work needing exactly-once, submit/status/cancel/requeue or cron semantics is a job (separate workload), not a hand-rolled coordinator
- No custom start/stop choreography, startup-gate framework or health-check abstraction: the framework's health-check support, its background-worker base and the default graceful shutdown suffice
- One cheap health check per real dependency (the database), tagged `ready`. Never put a dependency check on `/health/live`
- No `preStop` hook or raised grace period unless in-flight requests are measured to exceed the default; never force-exit the process
- Intervals, batch sizes and timeouts are typed configuration (`creating-configuration-options`), never literals

## Quick Reference

- `/health/live`: the process is up (no dependency checks). `/health/ready`: dependencies reachable. Both anonymous, documented as such. Set the paths explicitly in the deployment's health-check configuration; do not assume platform defaults (verify against the platform's schema)
- Use a startup check (or initial delay) for slow warm-up so liveness does not kill a starting instance
- Recurring work: a hosted worker honouring the stop signal, one timer loop, exceptions caught and logged so one failure does not end the loop
- Container platforms typically send `SIGTERM`, then `SIGKILL` after a grace period. The host drains in-flight requests by default; keep the host's shutdown timeout below the platform's grace period
- A background worker that handles per-tenant data takes the tenant only from the message envelope, one dependency scope per message, never from the payload body
- Fail fast on bad configuration (validate at startup), so a bad deploy never becomes ready

## Decision Tree

```
Is the process alive?                 -> /health/live, no dependency checks
Can it serve traffic?                 -> /health/ready (database, cache), tag "ready"
Recurring idempotent work in each replica? -> background worker
Needs exactly-once / job semantics?   -> separate scheduled or queue-driven workload (implementing-infrastructure-as-code)
In-flight requests outlive default drain? -> measure first, then grace period / preStop
```

## Examples

Example (dotnet pack): `AddHealthChecks()` with a database check tagged `ready`, `MapHealthChecks` for both routes with `AllowAnonymous()`, `HostOptions.ShutdownTimeout`, and an `ExpiredInviteCleaner : BackgroundService` on a `PeriodicTimer`. Code: `reference/dotnet.md`.

Health checks (illustrative shape; map to your platform's keys, verified against its schema):

```yaml
health_checks:
  startup:   { path: /health/live,  port: 8080, failure_threshold: 30, interval_seconds: 2 }
  liveness:  { path: /health/live,  port: 8080 }
  readiness: { path: /health/ready, port: 8080 }
```

## Quality Checklist

- [ ] Liveness has no dependency checks; readiness checks only real dependencies
- [ ] Health-check paths set explicitly in deployment configuration; health routes carry an explicit anonymous decision
- [ ] Background work is idempotent per replica, uses a new scope per iteration, honours the stop signal
- [ ] Intervals and timeouts come from typed configuration; validated at startup
- [ ] Shutdown timeout is below the platform's shutdown grace period

## Common Mistakes

| Wrong | Correct |
|-------|---------|
| Database check on `/health/live` (restart loop when the DB blips) | Liveness without dependencies |
| Request-scoped data context held by a long-lived worker | New scope per iteration |
| Busy loop ignoring the stop signal | Timer loop honouring the signal |
| Unhandled exception ends the loop silently | Catch, log, continue |
| Exactly-once work in a per-replica loop | A job workload |
| Migrations on startup in a shared environment | Pipeline migrate step |

## Related Skills

`implementing-observability`, `deploying-the-application`, `implementing-infrastructure-as-code`, the application-services skill of the chosen backend pack.
