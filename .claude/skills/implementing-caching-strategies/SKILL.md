---
name: implementing-caching-strategies
description: Implements caching only when a measured need exists, choosing a tenant-safe cache wrapper, an in-process cache for single-instance-safe non-tenant data, or a distributed cache (Redis) for data shared across scaled-out instances, with explicit expiration and invalidation. Use when a profiled read is slow or loads the database, or when reviewing a cache for staleness and tenant-leak risk.
---

# Implementing Caching Strategies

Design Principles: `.claude/agents/_SHARED-PATTERNS.md`.

Pack specifics: read `reference/<pack>.md` for the chosen pack (root CLAUDE.md Stack row); today `dotnet` (and `angular`). Cache types, the tenant wrapper and code live there.

## When NOT to Cache

A cache adds invalidation, staleness, tenant-leak and memory risk. Add one only if all hold:

- A measured problem exists (profiled latency or database load on this exact read); record the measurement in the PR
- The data tolerates staleness for the chosen expiry, or the write path can invalidate it explicitly
- Cheaper fixes were tried: an index, a better query, no change tracking on read-only queries, fewer round trips, a smaller projection (`tuning-postgresql-queries`)

Never cache per-request authorization decisions, data needing read-your-writes, or cheap results. Expiry and size limits are tunables: typed configuration (`creating-configuration-options`).

## Quick Reference

- Prefer one two-level mechanism (in-process L1 plus optional distributed L2, stampede protection built in) over a per-call-site choice between memory and distributed
- Tenant data (including reference data in a per-tenant database): feature code does not use a raw cache directly. It uses a thin tenant-aware wrapper that derives the key prefix (`t:{tenantId}:`) and a tag (`tenant:{tenantId}`) from the resolved tenant, never from a caller-supplied prefix. Skip the wrapper in a single-tenant product
- Anything that captures the tenant resolver or the tenant-aware cache has request scope, never singleton lifetime (a singleton would bind the first tenant for every later request)
- Offboarding or incident response that must drop one tenant's entries goes through an admin path using the tag, not key scanning (`KEYS`/`SCAN`)
- Genuinely non-tenant, process-wide data (static config) may use a plain in-process cache; say so in a comment
- Every entry has an explicit expiration; none lives forever
- Cache-aside: check, miss, query, store, return
- When more than one instance runs, an in-memory cache is per instance: acceptable only for data where brief divergence is harmless, otherwise add the distributed L2

## Decision Tree

```
Measured need?                         -> no: do not cache
Tenant data?                           -> tenant-aware wrapper over the two-level cache, never a raw in-process cache
Non-tenant, process-wide, staleness ok?-> in-process cache with a comment
Shared across instances and must agree?-> two-level cache with a distributed L2 (Redis)
Changed by a write elsewhere?          -> explicit invalidation in the write path; TTL alone is not correctness
One tenant must be purged?             -> tag-based admin purge
```

## Example

Example (dotnet pack): `HybridCache` behind an `ITenantCache` wrapper, a `Scoped` `CountryLookupService`, expiry from `IOptions<CacheOptions>`, `RemoveAsync` after `SaveChangesAsync`, optional Redis L2. Code and the `ValueTask`/`tags` parameter gotchas: `reference/dotnet.md`.

Distributed L2 (only after a measured need): endpoint from typed configuration and a secret from the platform's secret store; provision the cache cluster through your infrastructure-as-code tool (`implementing-infrastructure-as-code`, flag the tool choice).

## Quality Checklist

- [ ] A recorded measurement justifies the cache
- [ ] Explicit expiration from typed configuration; explicit invalidation where correctness depends on it
- [ ] Tenant data keyed and tagged by the resolved tenant; tenant-capturing services have request scope
- [ ] No authorization decision or read-your-writes data cached
- [ ] A test proves tenant A's entry is not served to tenant B

## Common Mistakes

| Wrong | Correct |
|-------|---------|
| Cache added because "it might be slow" | Measure first |
| Raw in-process cache for tenant data | Tenant-aware wrapper |
| Singleton service capturing the tenant cache | Request-scoped |
| No expiry | Explicit expiry |
| Relying on TTL for correctness-sensitive data | Invalidate in the write path |
| Purging by `KEYS`/`SCAN` | Tag-based removal |

## Related Skills

The application-services and database skills of the chosen backend pack, `creating-configuration-options`, `tuning-postgresql-queries`.
