# Observability: dotnet pack specifics

ASP.NET Core wiring for the rules in `SKILL.md`.

## Rules

- Baseline for every service: structured `ILogger` logging with scopes plus the `/health/*` endpoints (`managing-application-lifecycle`). A new endpoint needs nothing more by default.
- Use OpenTelemetry's built-in instrumentations (ASP.NET Core, Npgsql, `HttpClient`, runtime) once. Hand-write an `ActivitySource` or `Meter` only when a named SLO or a recurring incident cannot be answered by the built-ins.
- No logging or telemetry abstraction over `ILogger`/OpenTelemetry. Pick the right level (no chatty `Information` in loops).
- Sampling rate, exporter endpoint, service name and thresholds are configuration (`OTEL_*` env vars, Options, deployment configuration), not literals.
- JSON console logs with scopes so the log backend can query fields. Message templates (`{ReportId}`), never string interpolation.
- Request-scoped context (tenant, user id) is added once by middleware through `logger.BeginScope`, not repeated at each call.

## Example

```csharp
// Program.cs
builder.Logging.AddJsonConsole(o =>
{
    o.IncludeScopes = true;
    o.JsonWriterOptions = new JsonWriterOptions { Indented = false };
});

builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService(builder.Configuration["OTEL_SERVICE_NAME"] ?? "app-api"))
    .WithTracing(t => t
        .AddAspNetCoreInstrumentation()
        .AddNpgsql()                     // Npgsql.OpenTelemetry, documented by Npgsql
        .AddHttpClientInstrumentation()
        .AddOtlpExporter())              // endpoint/sampling from OTEL_* env vars
    .WithMetrics(m => m
        .AddAspNetCoreInstrumentation()
        .AddRuntimeInstrumentation()
        .AddOtlpExporter())
    .WithLogging(l => l.AddOtlpExporter());   // OTLP logs; drop this line and the console JSON logs are the only log output

// In a service: structured fields, no tenant parameter (the middleware scope carries it)
logger.LogInformation("Report {ReportId} exported in {DurationMs}ms", reportId, elapsedMs);
```

`.AddEntityFrameworkCoreInstrumentation()` (`OpenTelemetry.Instrumentation.EntityFrameworkCore`) is still prerelease: prefer `AddNpgsql()`, and pin the EF one only by an explicit decision. Redact `url.query`, `url.full`, `db.query.text` and `db.statement` before export: the log-redaction row in `src/Infrastructure/CLAUDE.md` (OD-012, OD-027 in the example domain) is required before the first deployment. Verify current package names and versions before pinning `OpenTelemetry.*` in `Directory.Packages.props`; add them with the first real use.

## Checklist and mistakes (dotnet items)

- JSON logs with scopes; templates, not interpolation; no PII, secrets or tokens.
- Built-in OpenTelemetry instrumentation only, until a named question requires more.
- Config via env vars/Options; no literal endpoint or sampling rate.

| Wrong | Correct |
|-------|---------|
| `LogInformation($"Report {id} exported")` | Message template with named fields |
| Tenant id passed to every log call | One scope in middleware |

Related: `creating-configuration-options`.
