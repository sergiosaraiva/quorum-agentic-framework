using System.Security.Claims;
using Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Authorization;

namespace Api.Features.Orders;

/// <summary>
/// Named authorization policies of the orders endpoints. <see cref="PolicyName"/> (BQ-006, decided in OD-011: any
/// authenticated caller sees all orders) requires an authenticated user and nothing else, and is the seam for all orders
/// endpoints: change its requirement and every orders endpoint follows. <see cref="CreatePolicyName"/> is carried by the
/// create endpoint in addition and is where create-only rights attach (BQ-021, OD-040); today it requires a subject id that
/// can be stored as the creator (BQ-018). The names are protocol constants, not tunables.
/// </summary>
public static class OrdersAuthorization
{
    public const string PolicyName = "orders";

    public const string CreatePolicyName = "orders-create";

    /// <summary>The OIDC subject claim, for a token handler that does not map it to <see cref="ClaimTypes.NameIdentifier"/> (OD-026).</summary>
    private const string SubjectClaimType = "sub";

    public static void AddOrdersPolicy(this AuthorizationOptions options)
    {
        options.AddPolicy(PolicyName, policy => policy.RequireAuthenticatedUser());
        options.AddPolicy(CreatePolicyName, policy => policy
            .RequireAuthenticatedUser()
            .RequireAssertion(context => CreatorId(context.User) is not null));
    }

    /// <summary>
    /// The caller's subject id (BQ-018, OD-026): the first non-blank of <see cref="ClaimTypes.NameIdentifier"/> and
    /// <c>sub</c>, exactly as issued. Null when there is none, or when the chosen value cannot be stored: longer than
    /// <see cref="Order.CreatedByMaxLength"/>, or holding U+0000, which PostgreSQL refuses in text (OD-020, TQ-035).
    /// An unusable value does not fall back to the other claim.
    /// </summary>
    internal static string? CreatorId(ClaimsPrincipal user)
    {
        var id = new[] { user.FindFirstValue(ClaimTypes.NameIdentifier), user.FindFirstValue(SubjectClaimType) }
            .FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));
        return id is { Length: <= Order.CreatedByMaxLength } && !id.Contains('\0') ? id : null;
    }
}
