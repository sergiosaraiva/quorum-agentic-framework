using Api.Features.Orders;

namespace Api.UnitTests;

/// <summary>VS-001 criterion 28 (BQ-017): exactly three uppercase letters A to Z.</summary>
public class CurrencyCodeTests
{
    [Theory]
    [InlineData("EUR", true)]
    [InlineData("ZZZ", true)] // no ISO 4217 membership check (OD-038)
    [InlineData("", false)]
    [InlineData("eur", false)]
    [InlineData("EUr", false)]
    [InlineData("EU", false)]
    [InlineData("EURO", false)]
    [InlineData("E1R", false)]
    [InlineData(" EUR", false)]
    [InlineData("EUR ", false)]
    [InlineData("EU ", false)]
    [InlineData("ÉUR", false)] // a non-ASCII uppercase letter
    [InlineData("EUＲ", false)] // fullwidth R
    [InlineData("EUR\n", false)]
    public void CurrencyCode_AcceptsOnlyThreeAsciiUppercaseLetters(string value, bool expected)
    {
        Assert.Equal(expected, new CurrencyCodeAttribute().IsValid(value));
    }

    [Fact]
    public void CurrencyCode_Null_IsLeftToRequired()
    {
        Assert.True(new CurrencyCodeAttribute().IsValid(null));
    }
}
