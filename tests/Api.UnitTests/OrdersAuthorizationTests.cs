using System.Security.Claims;
using Api.Features.Orders;
using Infrastructure.Persistence.Entities;

namespace Api.UnitTests;

/// <summary>VS-001 criteria 33 and 36 (BQ-018, OD-026, WA-1): which claim value becomes the creator id.</summary>
public class OrdersAuthorizationTests
{
    private static ClaimsPrincipal Principal(string? nameIdentifier, string? sub)
    {
        var claims = new List<Claim>();
        if (nameIdentifier is not null)
        {
            claims.Add(new Claim(ClaimTypes.NameIdentifier, nameIdentifier));
        }

        if (sub is not null)
        {
            claims.Add(new Claim("sub", sub));
        }

        return new ClaimsPrincipal(new ClaimsIdentity(claims, "test"));
    }

    [Theory]
    [InlineData("name-id", null, "name-id")]
    [InlineData(null, "subject", "subject")]
    [InlineData("name-id", "subject", "name-id")]
    [InlineData("", "subject", "subject")]
    [InlineData("  ", "subject", "subject")]
    [InlineData("", null, null)]
    [InlineData("  ", null, null)]
    [InlineData(null, "  ", null)]
    [InlineData("  ", "", null)]
    [InlineData(null, null, null)]
    [InlineData("name\u0000id", "subject", null)] // NUL cannot be stored, and the chosen claim has no fallback (OD-020, TQ-035)
    [InlineData(null, "sub\u0000ject", null)]
    public void CreatorId_TakesTheFirstNonBlankOfNameIdentifierThenSub(string? nameIdentifier, string? sub, string? expected)
    {
        Assert.Equal(expected, OrdersAuthorization.CreatorId(Principal(nameIdentifier, sub)));
    }

    [Fact]
    public void CreatorId_ValueAtTheColumnLength_IsReturnedAndOneLongerIsNot()
    {
        var longest = new string('u', Order.CreatedByMaxLength);

        Assert.Equal(255, Order.CreatedByMaxLength); // BQ-018: the OIDC sub length limit
        Assert.Equal(longest, OrdersAuthorization.CreatorId(Principal(longest, null)));
        Assert.Equal(longest, OrdersAuthorization.CreatorId(Principal(null, longest)));
        Assert.Null(OrdersAuthorization.CreatorId(Principal(longest + "u", null)));
        Assert.Null(OrdersAuthorization.CreatorId(Principal(null, longest + "u")));
    }

    [Fact]
    public void CreatorId_TooLongNameIdentifier_DoesNotFallBackToSub()
    {
        var tooLong = new string('u', Order.CreatedByMaxLength + 1);

        Assert.Null(OrdersAuthorization.CreatorId(Principal(tooLong, "subject")));
    }
}
