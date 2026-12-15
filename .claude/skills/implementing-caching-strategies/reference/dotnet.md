# Caching: dotnet pack specifics

.NET caching rules and code for `SKILL.md`.

## Rules

- Use `HybridCache` (package `Microsoft.Extensions.Caching.Hybrid`; in-process L1 plus optional distributed L2, stampede protection built in): one mechanism instead of a per-call-site choice between memory and distributed.
- Tenant data (including reference data in a per-tenant database): feature code does not inject `IMemoryCache`/`HybridCache` directly. It uses a thin `ITenantCache` wrapper that derives the key prefix (`t:{tenantId}:`) and a tag (`tenant:{tenantId}`) from the resolved tenant, never from a caller-supplied prefix. Skip the wrapper in a single-tenant product.
- Anything that captures the tenant resolver or `ITenantCache` is registered `Scoped`, never `Singleton` (a singleton would bind the first tenant for every later request).
- Offboarding or incident response that must drop one tenant's entries goes through an admin path using the tag, not key scanning (`KEYS`/`SCAN`).
- Genuinely non-tenant, process-wide data (static config) may use `IMemoryCache`; say so in a comment.
- Cheaper fixes before a cache include `AsNoTracking` (see `tuning-postgresql-queries`). Expiry and size limits are Options (`creating-configuration-options`).

## Decision tree (types)

```
Tenant data?                           -> ITenantCache (HybridCache-backed), never raw IMemoryCache
Non-tenant, process-wide, staleness ok?-> IMemoryCache with a comment
Shared across instances and must agree?-> HybridCache with a distributed L2 (Redis)
Changed by a write elsewhere?          -> explicit RemoveAsync in the write path; TTL alone is not correctness
One tenant must be purged?             -> tag-based admin purge
```

## Example

```csharp
// GetOrCreateAsync returns ValueTask<T>; keep the method ValueTask<T> (no implicit conversion to Task<T>).
public sealed class CountryLookupService(ITenantCache cache, AppDbContext db, IOptions<CacheOptions> options)
{
    public ValueTask<IReadOnlyList<CountryDto>> GetAllAsync(CancellationToken ct) =>
        cache.GetOrCreateAsync("countries:all", async innerCt =>
        {
            var rows = await db.Countries.AsNoTracking().ToListAsync(innerCt);
            return (IReadOnlyList<CountryDto>)rows.Select(r => new CountryDto(r.Code, r.Name)).ToList();
        }, new HybridCacheEntryOptions { Expiration = options.Value.LookupExpiration }, cancellationToken: ct);   // on HybridCache the 4th parameter is `tags`, so name the token
}

// Program.cs
builder.Services.AddHybridCache();   // package Microsoft.Extensions.Caching.Hybrid
builder.Services.AddScoped<CountryLookupService>();   // Scoped: it captures the tenant-aware cache
```

Write path:

```csharp
await db.SaveChangesAsync(ct);
await cache.RemoveAsync("countries:all", ct);   // invalidate explicitly
```

Distributed L2 (only after a measured need): register `AddStackExchangeRedisCache(...)` with the endpoint from Options and a secret from the platform's secret store; provision the cache cluster through your infrastructure-as-code tool (`implementing-infrastructure-as-code`, flag the tool choice).

## Checklist and mistakes (dotnet items)

- Tenant-capturing services are `Scoped`; explicit expiration from Options.

| Wrong | Correct |
|-------|---------|
| Raw `IMemoryCache` for tenant data | Tenant-aware wrapper |
| `Singleton` service capturing the tenant cache | `Scoped` |
| Purging by `KEYS`/`SCAN` | Tag-based removal |

Related: `creating-application-services-dotnet`, `database-dotnet`.
