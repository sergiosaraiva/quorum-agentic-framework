# Configuration options: dotnet pack specifics

The .NET Options pattern for the rules in `SKILL.md`. Applies to `src/Api` and `src/Infrastructure`.

## Rules

- A fixed domain or protocol constant (HTTP header name, unit conversion factor, state-machine status string) is a named `const` declared once in the owning type, not an Options property.
- One `sealed class` per logical section, bound once, injected as `IOptions<T>`. `IOptionsMonitor<T>` only when the value genuinely changes without a restart.
- Validate at startup: `ValidateDataAnnotations().ValidateOnStart()`. Fail fast, not three requests into production.
- Never read `IConfiguration["Some:Key"]` in services; bind once, inject the typed options.
- Defaults must be safe (a conservative limit, never `int.MaxValue`); a required value has no default and fails startup when missing.

## Decision tree (types)

```
Can the value ever differ by environment, tenant or deployment, or will someone tune it?
  No  -> named const in the owning type; no Options class
Differs per tenant?           -> database (tenant data), not appsettings
Differs per environment?      -> Options class, value from appsettings / env (deployment configuration)
Changes only on redeploy?     -> IOptions<T>
Changes at runtime (flag)?    -> IOptionsMonitor<T>
Is a secret?                  -> platform's secret store surfaced as env/config; user-secrets locally; never appsettings.json
Extending an existing section?-> add a property to that class; a new class only for a new logical section
```

## Example

```csharp
public sealed class ReportingOptions
{
    public const string SectionName = "Reporting";

    [Range(1, 500)] public int MaxRowsPerExport { get; init; } = 100;
    [Required] public string ExportBucketName { get; init; } = string.Empty;
}

// Program.cs
builder.Services.AddOptions<ReportingOptions>()
    .Bind(builder.Configuration.GetSection(ReportingOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

public sealed class ReportExportService(IOptions<ReportingOptions> options)
{
    private const string KeyPrefix = "exports/";   // never varies -> const, not config
    private readonly ReportingOptions _options = options.Value;
    // use _options.MaxRowsPerExport, _options.ExportBucketName
}
```

## Secrets

Locally `builder.Configuration.AddUserSecrets<Program>()` (`dotnet user-secrets set "Database:ConnectionString" "${VALUE}"`); when deployed, the platform's secret store surfaces the value as a normal configuration key. App code is identical; only the provider differs. Put an actionable message on `[Required]` telling a developer which `user-secrets set` command to run. `[Required]` on a non-nullable `int` with a default is redundant; use `int?` when "unset" must be distinguishable.

## Checklist and mistakes (dotnet items)

- `ValidateDataAnnotations().ValidateOnStart()` on every registration.
- One options class per logical section, `SectionName` const beside it, no speculative properties.
- A new option is also set in `.env.example` and `appsettings.json` (drift: `verifying-cross-file-coupling`).
- No secret in any `appsettings*.json`.

| Wrong | Correct |
|-------|---------|
| `if (rows > 500)`, `TimeSpan.FromSeconds(10)`, a literal vendor URL | Validated Options property |
| Options property for something identical everywhere forever | `private const` |
| `configuration["A:B"]` scattered in services | Bind once to a typed class |
| Secret committed to appsettings | Platform's secret store / user-secrets |
| No startup validation | `ValidateOnStart()` |
| One mega `AppOptions` | One class per section |

Related: `creating-application-services-dotnet`.
