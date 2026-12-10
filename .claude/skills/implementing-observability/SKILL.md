---
name: implementing-observability
description: Implements structured logging, metrics and distributed tracing for a web app (backend and frontend) with JSON logs, OpenTelemetry (OTLP) to the metrics and log backend the adopter chose, and alerts that page a human on user-impact signals. Use when adding logging, tracing or metrics, wiring OpenTelemetry, defining alarms, or reviewing what a service emits.
---

# Implementing Observability

Design Principles: `.claude/agents/_SHARED-PATTERNS.md`. Observability is a required concern; do it with the least machinery that answers real operational questions.

Pack specifics: read `reference/<pack>.md` for the chosen pack (root CLAUDE.md Stack row); today `dotnet` (and `angular`). Logger, OpenTelemetry wiring code and package notes live there.

## Proportionality

- Baseline for every service: structured logging with scopes plus the `/health/*` endpoints (`managing-application-lifecycle`). A new endpoint needs nothing more by default
- Use OpenTelemetry's built-in instrumentations (web framework, database driver, HTTP client, runtime) once. Hand-write a custom span source or meter only when a named SLO or a recurring incident cannot be answered by the built-ins
- Alarm only on user-impact signals you would act on at 3am (error rate, p99 latency, queue depth). Each alarm has an owner and a runbook line
- No logging or telemetry abstraction over the platform logger/OpenTelemetry. Pick the right level (no chatty info-level logs in loops). Never log PII, secrets or tokens
- Sampling rate, exporter endpoint, service name and thresholds are configuration (`OTEL_*` env vars, typed configuration, deployment configuration), not literals
- Audit (for auditors: who did what, append-only) and logging (technical diagnostics) are separate concerns with separate storage

## Quick Reference

- JSON console logs with scopes so the log backend can query fields
- Structured message templates with named fields, never string interpolation
- A correlation id (trace id) on every log line; propagate it to outbound calls and return it in error responses
- Request-scoped context (tenant, user id) is added once by middleware as a log scope, not repeated at each call
- Instrument every external dependency (database, object store, third-party API) so a trace shows the full path
- Frontend errors reach the backend through a small error-reporting endpoint or a browser telemetry exporter; verify the choice before adding a vendor SDK

## Decision Tree

```
Debug one request?             -> structured logs with the trace id
Is the system healthy now?     -> metrics + alerts in the chosen backend
Where is the time going?       -> distributed tracing (OpenTelemetry -> your OTLP collector)
Would this page someone at 3am?-> alarm on error rate or p99, not raw CPU
Need an audit trail?           -> separate append-only audit table/service, not logs
```

## Examples

Example (dotnet pack): `AddJsonConsole` with scopes, `AddOpenTelemetry()` with ASP.NET Core, Npgsql, `HttpClient` and runtime instrumentation plus OTLP exporters, and `logger.LogInformation("Report {ReportId} exported in {DurationMs}ms", ...)`. Code, the prerelease EF Core instrumentation caveat and the span-attribute redaction rule (`url.query`, `url.full`, `db.query.text`, `db.statement`; OD-012, OD-027): `reference/dotnet.md`. Whatever the stack, redact those attributes before export.

Alarm sketch (user-impact signals):

| Alarm | Signal | Action |
|-------|--------|--------|
| API 5xx rate | 5xx / requests over 5 min above an agreed threshold | page on-call, runbook link |
| p99 latency | p99 above SLO for 10 min | page or ticket by severity |
| Queue depth/age | oldest message age growing | ticket, page if customer-visible |

Alarm definitions are infrastructure: define them as code with the tool your team chose (`implementing-infrastructure-as-code`); flag it if no path is confirmed. Never create alerts by hand in a console. The metrics and log backend is the adopter's choice, recorded in a TQ or OD record.

## Quality Checklist

- [ ] JSON logs with scopes; templates, not interpolation; no PII, secrets or tokens
- [ ] Trace id correlates logs, traces and error responses
- [ ] Built-in OpenTelemetry instrumentation only, until a named question requires more
- [ ] Config via env vars/typed configuration; no literal endpoint or sampling rate
- [ ] Each alarm has an owner and a runbook line; audit stays separate from logs

## Common Mistakes

| Wrong | Correct |
|-------|---------|
| String-interpolated log message | Message template with named fields |
| Logging a token or a full request body | Log ids and outcomes |
| Alarm on CPU% | Alarm on error rate or p99 |
| Custom metrics for every endpoint | Built-ins first |
| Tenant id passed to every log call | One scope in middleware |
| Audit events written only to application logs | Dedicated audit record |

## Related Skills

`managing-application-lifecycle`, `deploying-the-application`, `implementing-infrastructure-as-code`, `creating-configuration-options`.
