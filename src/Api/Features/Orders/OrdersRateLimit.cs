using System.Globalization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Api.Options;
using Microsoft.AspNetCore.RateLimiting;

namespace Api.Features.Orders;

/// <summary>
/// Per-user limits of the order list and search endpoint (TQ-007, decided in OD-018) and of create (TQ-028): a fixed window
/// and a concurrency cap each, counted separately per policy. Both policies use the same values from
/// <see cref="RateLimitingOptions"/>; the policy names and the anonymous partition key are protocol constants.
/// </summary>
public static class OrdersRateLimit
{
    public const string PolicyName = "orders-list";

    public const string CreatePolicyName = "orders-create";

    public const string TooManyRequestsTitle = "Too many requests.";

    /// <summary>Problem type for 429 (RFC 6585 section 4); the framework defaults carry no type for this status. A protocol constant.</summary>
    public const string TooManyRequestsType = "https://www.rfc-editor.org/rfc/rfc6585#section-4";

    /// <summary>
    /// Shared bucket for callers without an identifiable principal (OD-026): anonymous callers, whom authentication rejects
    /// before the limiter in practice, and authenticated tokens with neither subject claim.
    /// </summary>
    internal const string AnonymousPartitionKey = "anonymous";

    /// <summary>
    /// Concurrency partition of every request that no limit applies to. No limited request can produce it, because a limited
    /// key always carries a policy name, whatever a claim contains (TQ-034).
    /// </summary>
    private static readonly (string Policy, string User) Unlimited = (string.Empty, string.Empty);

    /// <summary>Partition key: the authenticated principal's stable id (never a name or customer data), else the anonymous bucket.</summary>
    internal static string PartitionKey(ClaimsPrincipal? user) =>
        user?.Identity?.IsAuthenticated == true
            ? user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? AnonymousPartitionKey
            : AnonymousPartitionKey;

    public static void AddOrdersRateLimits(this RateLimiterOptions options, RateLimitingOptions limits)
    {
        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

        // OD-029, TQ-028: a per-user cap on requests running at the same time, so one user cannot hold many slow requests
        // open. The built-in limiter allows one limiter per policy, so this one is global and applies only to endpoints that
        // carry one of the two policies; the fixed-window policies below still count requests that pass it. The partition is
        // the pair (policy, user), so each policy has its own slots.
        options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, (string Policy, string User)>(context =>
            context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName is { } policy
            && policy is PolicyName or CreatePolicyName
                ? RateLimitPartition.GetConcurrencyLimiter((policy, PartitionKey(context.User)), _ => new ConcurrencyLimiterOptions
                {
                    PermitLimit = limits.ConcurrentRequestsPerUser,
                    QueueLimit = 0,
                })
                : RateLimitPartition.GetNoLimiter(Unlimited));

        // One window per policy and user: the middleware keeps the partitions of different named policies apart.
        AddFixedWindowPolicy(options, PolicyName, limits);
        AddFixedWindowPolicy(options, CreatePolicyName, limits);

        options.OnRejected = async (context, ct) =>
        {
            var http = context.HttpContext;
            if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
            {
                http.Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
            }

            http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
            // Written through IProblemDetailsService so the body has the same shape (type, traceId) as every other
            // problem response; the title is fixed and echoes nothing from the request. TryWriteAsync: a caller whose Accept
            // header excludes JSON gets the bare 429 (status and Retry-After set above), not an exception and a 500.
            await http.RequestServices.GetRequiredService<IProblemDetailsService>().TryWriteAsync(new ProblemDetailsContext
            {
                HttpContext = http,
                ProblemDetails = { Status = StatusCodes.Status429TooManyRequests, Title = TooManyRequestsTitle, Type = TooManyRequestsType },
            });
        };
    }

    private static void AddFixedWindowPolicy(RateLimiterOptions options, string policyName, RateLimitingOptions limits) =>
        options.AddPolicy(policyName, context =>
            RateLimitPartition.GetFixedWindowLimiter(PartitionKey(context.User), _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = limits.PermitLimit,
                Window = TimeSpan.FromSeconds(limits.WindowSeconds),
                QueueLimit = 0,
            }));
}
