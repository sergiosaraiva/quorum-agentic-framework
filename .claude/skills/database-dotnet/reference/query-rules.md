# EF Core Query Rules (dotnet pack)

Owner of the EF Core forms of the data-access checks in `quality-guardian` (Data-Access Safety Checklist), `code-engineer` (Data access row) and `security-engineer` (Input and API row).

| Rule | EF Core form |
|------|--------------|
| Untracked reads | Reads use `AsNoTracking()`, or a projection whose result holds no entity instances, including inside anonymous types (a projection that returns entities is still tracked); never a tracked graph of a large set |
| No N+1 | No query or lazy load inside a loop; use `Include` or a projection |
| Filter before materialising | No `ToList()` before `Where`; filter and sort server-side |
| Bounded results | `Take` or paging on every list query, with a server-side cap, on growing tables |
| No silent client evaluation | Since EF Core 3.0 an untranslatable predicate throws; client evaluation happens only in the final projection or after an explicit `AsEnumerable()`/`ToList()`, which must not run over a large set |
| Raw SQL | Interpolated strings passed to `FromSql`, `SqlQuery<T>` or `ExecuteSqlAsync` are parameterised; the `*Raw` variants only with constant SQL text or explicit parameters; never concatenation, and never an interpolated `$""` string passed to a `*Raw` method |

Migrations and schema: `writing-migrations-dotnet`. Measuring a slow query: `tuning-postgresql-queries`.
