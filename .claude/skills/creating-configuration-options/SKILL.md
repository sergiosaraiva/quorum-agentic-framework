---
name: creating-configuration-options
description: Owns the no-hard-coded-values pattern, strongly-typed configuration classes bound once and validated at startup, and when NOT to add configuration at all. Use when a value (URL, limit, timeout, threshold, page size, feature switch, name) would otherwise appear as a literal in logic, or when adding a new setting.
---

# Creating Configuration Options

This skill owns the "no hard-coded values" rule; other skills point here. Principle: `.claude/agents/_SHARED-PATTERNS.md`.

Pack specifics: read `reference/<pack>.md` for the chosen pack (root CLAUDE.md Stack row); today `dotnet` (and `angular`). Code, binding API and secret tooling live there.

## Quick Reference

- A value that can differ per environment, tenant or deployment, or that someone may need to tune (URLs, ids, names, thresholds, limits, rates, timeouts, page sizes, feature switches) never appears as a literal in logic. It comes from typed configuration (settings files, env vars), the database (tenant-varying), or deployment configuration. Secrets never in source
- A fixed domain or protocol constant (HTTP header name, unit conversion factor, state-machine status string) is a named constant declared once in the owning type, not a configuration property
- One typed class per logical section, bound once and injected; a reloadable variant only when the value genuinely changes without a restart
- Validate at startup: fail fast, not three requests into production
- Never read raw configuration keys in services; bind once, inject the typed object
- Defaults must be safe (a conservative limit, never unbounded); a required value has no default and fails startup when missing

## Decision Tree

```
Can the value ever differ by environment, tenant or deployment, or will someone tune it?
  No  -> named constant in the owning type; no configuration class
  Yes -> continue
Differs per tenant?           -> database (tenant data), not settings files
Differs per environment?      -> typed class, value from settings / env (deployment configuration)
Changes only on redeploy?     -> plain typed injection
Changes at runtime (flag)?    -> reloadable typed injection
Is a secret?                  -> platform's secret store surfaced as env/config; local secret store in dev; never a committed settings file
Extending an existing section?-> add a property to that class; a new class only for a new logical section
```

## Examples

Example (dotnet pack): `ReportingOptions` with `[Range]`/`[Required]`, bound with `ValidateDataAnnotations().ValidateOnStart()` and injected as `IOptions<T>`; secrets via `dotnet user-secrets` locally. Full code: `reference/dotnet.md`.

## Quality Checklist

- [ ] No literal URL, id, name, threshold, limit, rate, timeout, page size or switch in logic
- [ ] Nothing that can never vary became a config knob
- [ ] One class per logical section, section name constant beside it, no speculative properties
- [ ] Validation at startup on every registration
- [ ] No secret in any committed settings file
- [ ] A new option is also set where each environment is configured (deployment configuration, `.env.example`, settings file); drift is checked by `verifying-cross-file-coupling`

## Common Mistakes

| Wrong | Correct |
|-------|---------|
| A literal limit, timeout or vendor URL in logic | Validated typed configuration |
| Configuration property for something identical everywhere forever | Named constant |
| Raw keys read scattered in services | Bind once to a typed class |
| Secret committed to a settings file | Platform's secret store / local secret store |
| Tenant-specific value in a settings file | Tenant data in the database |
| No startup validation | Validate at startup |
| One mega options class | One class per section |

## Related Skills

The application-services skill of the chosen backend pack, `deploying-the-application` (how values and secrets reach the running app), `verifying-cross-file-coupling`.
