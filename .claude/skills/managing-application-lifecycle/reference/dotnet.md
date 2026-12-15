# Application lifecycle: dotnet pack specifics

ASP.NET Core host rules and code for `SKILL.md`.

## Rules

- No `BackgroundService` for work a request, a migration step or an existing job already does. Add one only for recurring work that is idempotent in every replica.
- No custom start/stop choreography, startup-gate framework or health-check abstraction: `AddHealthChecks()`, `BackgroundService` and the default graceful shutdown suffice. Never `Environment.Exit`.
- Minimal hosting (`WebApplication.CreateBuilder`), no `Startup.cs`.
- `/health/live`: `Predicate = _ => false` (no dependency checks). `/health/ready`: checks tagged `ready`. Both `AllowAnonymous()`.
- Recurring work: `BackgroundService` via `AddHostedService<T>()`, honouring `stoppingToken`, one `PeriodicTimer` loop, exceptions caught and logged so one failure does not end the loop.
- The host drains in-flight requests by default; keep `HostOptions.ShutdownTimeout` below the platform's grace period.
- Per-tenant background work takes the tenant only from the message envelope, one DI scope per message, never from the payload body.
- Fail fast on bad configuration (`ValidateOnStart()`), so a bad deploy never becomes ready. Intervals and timeouts are Options (`creating-configuration-options`).
- One cheap health check per real dependency (the database), tagged `ready`.

## Example: health checks and shutdown

```csharp
// Program.cs
builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>("database", tags: ["ready"]);
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(25));  // from Options in real code

app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") }).AllowAnonymous();
```

## Example: background service

```csharp
public sealed class ExpiredInviteCleaner(
    IServiceScopeFactory scopes, IOptions<CleanupOptions> options, TimeProvider clock, ILogger<ExpiredInviteCleaner> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.Value.Interval);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();            // DbContext is scoped
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var removed = await db.Invites.Where(i => i.ExpiresAt < clock.GetUtcNow())
                    .ExecuteDeleteAsync(stoppingToken);            // idempotent: safe in every replica
                logger.LogInformation("Removed {Count} expired invites", removed);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
            catch (Exception ex) { logger.LogError(ex, "Invite cleanup failed"); }
        }
    }
}
builder.Services.AddHostedService<ExpiredInviteCleaner>();
```

## Checklist and mistakes (dotnet items)

- Liveness has no dependency checks; readiness checks only real dependencies; health routes carry an explicit anonymous decision.
- Background work uses a new scope per iteration, honours `stoppingToken`; `ValidateOnStart()` on options.

| Wrong | Correct |
|-------|---------|
| `DbContext` injected into a singleton hosted service | `IServiceScopeFactory`, scope per iteration |
| `while(true)` + `Task.Delay` ignoring `stoppingToken` | `PeriodicTimer` + token |
| Unhandled exception ends the loop silently | Catch, log, continue |

Related: `creating-application-services-dotnet`.
