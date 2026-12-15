---
name: verifying-cross-file-coupling
description: Use when verifying that files which must agree have not drifted. Six coupling categories C1-C6 (backend DTO and frontend type, ORM and raw SQL, typed configuration and deployment configuration, container and app config, dependency and image-tag pins, duplicated formulas). Used by regression-detective and documentation-reviewer.
---

# Verifying Cross-File Coupling

## Quick Reference

| Code | Coupling | File A | File B |
|------|----------|--------|--------|
| C1 | Backend DTO and frontend type | backend DTO definitions (example, dotnet pack: `src/Api/Features/**/Dtos.cs`) | frontend types (example, angular pack: `frontend/src/app/**/models.ts`, landed `features/orders/models.ts`, `**/*.model.ts` or inline interface) |
| C2 | ORM entity or query shape and raw SQL | ORM entity types and configurations (example, dotnet pack: `src/Infrastructure/**/Entities`) | hand-written SQL: migrations, reports, seed scripts |
| C3 | Typed application configuration and deployment configuration | typed configuration classes and settings files (example, dotnet pack: `**/*Options.cs`, `appsettings.json`, `IOptions<T>`) | Deployment configuration `env` entries (possibly in another repo) |
| C4 | Container or deployment config and app startup expectations | `Dockerfile`, compose file, deployment health checks/resources/`env` | the host's required config and health endpoints (example, dotnet pack: `Program.cs`) |
| C5 | Version pins and their other pin sites | package manifests (example: `*.csproj`, `package.json`), an image tag | lock files; every other file pinning the same image (compose, Testcontainers constant, `Dockerfile FROM`) must show the identical tag |
| C6 | Duplicated business formula | any two files computing the "same" thing | - |

**Cross-repo note**: if deployment configuration lives in a separate repository, check C3/C4 only when that file is supplied with the diff. Otherwise report them as `unaudited (blocked)`; never reconstruct a values file from memory.

## Workflow

For each category the diff touches:

1. Identify File A and File B.
2. Read both; never infer B from A's name.
3. Diff the shapes: field names, types, nullability, casing. Verify the real wire casing against what the frontend type expects (example, dotnet pack: the default `System.Text.Json` web policy is camelCase).
4. Report drift with both file + anchor citations (line optional in review output) and the runtime consequence.

## Examples

**C1** (example, dotnet/angular pack)
```csharp
// Dtos.cs
public sealed record ReportDto(Guid Id, string Title, string Status);
```
```typescript
// models.ts
export interface ReportDto { id: string; title: string; state: string }   // drift: wire name is "status"
```
Finding: `state` is always `undefined` at runtime. The compiler cannot catch it because HTTP responses are untyped at the boundary.

**C3** (example, dotnet pack)
```csharp
public sealed class ReportingOptions { [Required] public string ExportBucketName { get; init; } = ""; }
```
```yaml
env:
  - name: Reporting__ExportBucket        # should be Reporting__ExportBucketName
    value: ${EXPORT_BUCKET}
```
Finding: startup fails (or silently binds empty) because the double-underscore key does not match the bound property. `ValidateOnStart()` turns this into a loud failure; verify it is enabled.

**C5**
```
compose.yaml: postgres:16.4        Testcontainers constant: postgres:16.3
```
Finding: tests run against a different server version than local dev. Use one constant for the tag.

**C6** (example, dotnet pack)
```csharp
// ReportService: items.Sum(i => i.Price * i.Quantity) * (1 - discountRate)
// InvoiceService: items.Sum(i => i.UnitPrice * i.Qty) * (1 - discount)   // rounding fixed only in ReportService
```
Finding: copies that must agree have already drifted. Extract one shared calculator (source of truth). If the copies are merely similar and need not agree, leave them; duplication beats the wrong abstraction.

## Quality Checklist

- [ ] Both sides of every claimed coupling were actually read
- [ ] Wire casing and nullability verified, not assumed
- [ ] Config keys checked against the real binding path (example, dotnet pack: section nesting with `__`)
- [ ] Every pin site of an image or package compared
- [ ] Formula findings recommend extraction when copies must agree
- [ ] Unreachable files reported as `unaudited`, not skipped silently

## Related Skills

- `detecting-regressions`: B1, B3, B4 map onto C1, C3, C6
- `creating-api-clients-<frontend pack>`: the C1 frontend side (example: `creating-api-clients-angular`)
