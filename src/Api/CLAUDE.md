# src/Api guide

This file exists because it is loaded when you work under `src/Api/`; the nearest CLAUDE.md wins and adds API-specific conventions to the root guide.

## Layout

| Path | Holds |
|------|-------|
| `Program.cs` | composition root only: options, auth, health checks, endpoint mapping |
| `Features/<Feature>/` | `<Feature>Endpoints.cs`, `<Feature>Service.cs`, `Dtos.cs`; nothing shared between features except via `Common/` once 3 features need it |
| `Options/` | typed options classes, one per config section, validated at startup |

## Conventions

| Topic | Rule |
|-------|------|
| Endpoints | static `Map<Feature>Endpoints(this IEndpointRouteBuilder)` returning the `IEndpointRouteBuilder` it received (as `MapOrdersEndpoints` does); the group calls `RequireAuthorization("<feature policy>")` explicitly with a named policy per feature group, registered in `Program.cs` from a constant in the feature folder (the seam for roles; Immutable Rule 7). A test asserts every endpoint outside the anonymous allow-list (health, OpenAPI) carries authorization metadata. An anonymous endpoint needs `AllowAnonymous()` plus a comment saying why. An endpoint that needs more than the group's right adds a second named policy, registered with the first: `POST /api/orders` also carries `orders-create` (`OrdersAuthorization`), which answers 403 to a caller without a storable subject id (first non-blank of `NameIdentifier` then `sub`; over 255 characters or containing U+0000 is unusable, with no fallback; BQ-018, OD-026, TQ-035) and is where create-only rights attach (BQ-021, OD-040) |
| DTOs | `record` types; validate with DataAnnotations or FluentValidation at the boundary; never expose EF entities |
| Services | concrete classes, scoped; add an interface only at a real seam (external I/O, test boundary) |
| Options | `services.AddOptions<T>().BindConfiguration("Section").ValidateDataAnnotations().ValidateOnStart()`; no `IConfiguration["x"]` reads in logic |
| Auth | JWT bearer from the `Auth` section (`Authority`, `Audience`); the identity provider authenticates, the API authorizes via policies |
| Errors | `Results.Problem` (RFC 9457 problem details); never leak exception text. `ValidationProblem` error keys are camelCase on every endpoint and tests assert them case-sensitively. A `BadHttpRequestException` maps to its own 4xx through `ExceptionHandlerOptions.StatusCodeSelector`, so Development never answers a client error with a 500. A custom problem response (for example 429, or the 413 of `Common/RequestBodyLimit`) is written through `IProblemDetailsService`. A database command timeout is a 503 problem response with fixed text and a `Retry-After` of `Database:RetryAfterSeconds` (`Common/DatabaseTimeoutProblem`, OD-025, OD-029); every other exception keeps its status |
| Pagination | every list endpoint takes `page` and `pageSize` as `string?`, parses them explicitly (`PagingQuery.Parse`; reject text, decimals, NUL and out-of-range values with `TypedResults.ValidationProblem` keyed by the parameter name), clamps `pageSize` to a configured maximum and rejects a `page` above `Orders:MaxPageNumber` with a 400 keyed `page` (fixed message, TQ-015, OD-025); paging arithmetic must not overflow on a huge `page` |
| Limits | a list or search endpoint, and `POST /api/orders` (TQ-028), is rate limited per user with the built-in rate limiter: a fixed window, and at most `RateLimiting:ConcurrentRequestsPerUser` (default 4) of one user's requests at once, a 429 beyond either (OD-018, OD-029). Both are counted per user and per policy (`orders-list`, `orders-create`), with the same `RateLimiting` values, so create has its own budget. The concurrency cap is the one `GlobalLimiter` in `OrdersRateLimit`, partitioned by (policy, user): a new limited policy must be added to it, and requests with no limit use a pair no limited request can produce (TQ-034). `POST /api/orders` also caps its body at `Orders:MaxCreateRequestBytes` (default 8192, range 2048 to 1048576, TQ-029): a declared `Content-Length` over it is a 413 problem response (`Common/RequestBodyLimit`, after `UseRateLimiter`, so 401, 403 and 429 come first); a body with no declared length is stopped by the server while it is read, may get a bare 413, and its chunk framing counts toward the limit (`TestServer` does not enforce this part; test it with `UseKestrel`). Every EF command has a command timeout (default 10 s, OD-025). The values come from validated Options (`Orders`, `RateLimiting`, `Database`). The Npgsql pool is bounded by `Database:MaxPoolSize` (default 20) and a request waits at most `Database:ConnectionWaitTimeoutSeconds` (default 5) for a connection, then a 503 with `Retry-After`; `DatabaseConnectionString.WithPoolSettings` applies both, overrides the same keys in the string, forces `Pooling=true` and caps a `Minimum Pool Size` at the maximum. Keep instances times `MaxPoolSize` below the server `max_connections`; a list request runs two commands, so its worst case is about 2 x (wait + command timeout); `/health/ready` shares the pool and can flap under saturation, so set the probe timeout accordingly (OD-030). The rate-limit partition is the `NameIdentifier` claim, then `sub`: the identity provider must issue one of them for every token that calls the orders API; tokens with neither share one bucket per policy (OD-026). Each adopter confirms its provider and records a TQ if it differs |
| Health | `/health/live` (anonymous, no dependencies) and `/health/ready` (anonymous, returns no data, includes the database check tagged `ready`) for liveness and readiness probes |
| Logging | `ILogger<T>` structured messages; no secrets, tokens or personal data in logs |

## Do not

- Put business rules in endpoint lambdas; they call the service.
- Return `IQueryable` or tracked entities from a service.
- Add a feature folder dependency on another feature; extract to `Common/` at the third consumer.
