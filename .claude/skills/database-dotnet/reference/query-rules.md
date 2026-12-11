# EF Core Query Rules (dotnet pack)

Owner of the EF Core forms of the data-access checks in `quality-guardian` (Data-Access Safety Checklist), `code-engineer` (Data access row) and `security-engineer` (Input and API row).

| Rule | EF Core form |
|------|--------------|
| Untracked reads | Reads use `AsNoTracking()` or a projection (`Select`); never a tracked graph of a large set |
| No N+1 | No query or lazy load inside a loop; use `Include` or a projection |
| Filter before materialising | No `ToList()` before `Where`; filter and sort server-side |
| Bounded results | `Take` or paging on every list query, with a server-side cap, on growing tables |
| No silent client evaluation | No client-evaluated expression over a large set; keep the predicate translatable to SQL |
| Raw SQL | Interpolated, parameterised family only (`FromSql`, `SqlQuery<T>`, `ExecuteSqlAsync`); the `*Raw` variants only with constant SQL text or explicit parameters; never concatenated or string-interpolated input |

Migrations and schema: `writing-migrations-dotnet`. Measuring a slow query: `tuning-postgresql-queries`.
