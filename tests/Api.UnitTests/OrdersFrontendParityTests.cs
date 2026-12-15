using System.Text.Json;
using System.Text.RegularExpressions;
using Api.Features.Orders;
using Infrastructure.Persistence.Entities;

namespace Api.UnitTests;

/// <summary>
/// WA-4, criterion 30 (VS-004 R3): the status choices and the filter query keys of the Angular screen equal the backend
/// vocabulary. VS-001 criterion 31 (BQ-017): so do the response fields; criterion 62: and the create request fields. The test reads
/// <c>frontend/src/app/features/orders/models.ts</c>; each constant sits on one line there.
/// </summary>
public class OrdersFrontendParityTests
{
    private const string ModelsRelativePath = "frontend/src/app/features/orders/models.ts";
    private const string SolutionFile = "Quorum.slnx";

    [Fact]
    public void FrontendOrderStatuses_EqualOrderStatusesAll()
    {
        var frontend = ReadQuotedValues("ORDER_STATUSES");

        Assert.Equal(OrderStatuses.All, frontend);
    }

    [Fact]
    public void FrontendFilterKeys_EqualOrderListFilterKeys()
    {
        var frontend = ReadQuotedValues("FILTER_KEYS");

        Assert.Equal(
            [OrderListFilter.CustomerNameKey, OrderListFilter.StatusKey, OrderListFilter.CreatedFromKey, OrderListFilter.CreatedToKey],
            frontend);
    }

    [Fact]
    public void FrontendOrderResponseFields_EqualOrderResponseProperties()
    {
        var frontend = ReadQuotedValues("ORDER_RESPONSE_FIELDS");

        // The wire names: the API's JSON options use the camelCase web policy.
        Assert.Equal(typeof(OrderResponse).GetProperties().Select(p => JsonNamingPolicy.CamelCase.ConvertName(p.Name)), frontend);
    }

    [Fact]
    public void FrontendCreateOrderFields_EqualCreateOrderRequestProperties()
    {
        var frontend = ReadQuotedValues("CREATE_ORDER_FIELDS");

        // The wire names, in declaration order: the API's JSON options use the camelCase web policy.
        Assert.Equal(typeof(CreateOrderRequest).GetProperties().Select(p => JsonNamingPolicy.CamelCase.ConvertName(p.Name)), frontend);
    }

    [Fact]
    public void ParseQuotedArray_SingleQuotedTokens_ReturnsTheValuesInOrder()
    {
        var values = ParseQuotedArray("export const X = ['a', 'b' ,'c'] as const;");

        Assert.Equal(["a", "b", "c"], values);
    }

    [Theory]
    [InlineData("export const X = ['a', \"b\"] as const;")]
    [InlineData("export const X = ['a', `b`] as const;")]
    [InlineData("export const X = ['a', b] as const;")]
    [InlineData("export const X = ['a', 'b',] as const;")]
    [InlineData("export const X = 'a', 'b' as const;")]
    public void ParseQuotedArray_AnyTokenThatIsNotSingleQuoted_Fails(string declaration)
    {
        Assert.Throws<FormatException>(() => ParseQuotedArray(declaration));
    }

    private static List<string> ReadQuotedValues(string constantName)
    {
        var path = Path.Combine(FindRepositoryRoot(), ModelsRelativePath);
        Assert.True(File.Exists(path), $"{ModelsRelativePath} not found under the repository root");

        var line = File.ReadLines(path).FirstOrDefault(l => l.StartsWith($"export const {constantName} =", StringComparison.Ordinal));
        Assert.True(line is not null, $"{ModelsRelativePath} has no single-line 'export const {constantName} =' declaration");

        return ParseQuotedArray(line);
    }

    /// <summary>
    /// The text between <c>[</c> and <c>]</c>, split on commas; every trimmed token must be exactly one single-quoted string.
    /// Any other token (double quotes, backticks, an identifier, a trailing comma) throws, so the parity check never
    /// compares against a silently shortened list.
    /// </summary>
    private static List<string> ParseQuotedArray(string declaration)
    {
        var open = declaration.IndexOf('[', StringComparison.Ordinal);
        var close = declaration.IndexOf(']', StringComparison.Ordinal);
        if (open < 0 || close < open)
        {
            throw new FormatException($"No [ ... ] array in: {declaration}");
        }

        var tokens = declaration[(open + 1)..close].Split(',').Select(t => t.Trim()).ToList();
        var values = new List<string>();
        foreach (var token in tokens)
        {
            var match = Regex.Match(token, "^'([^']*)'$");
            if (!match.Success)
            {
                throw new FormatException($"Array token is not a single-quoted string: [{token}] in: {declaration}");
            }

            values.Add(match.Groups[1].Value);
        }

        return values;
    }

    private static string FindRepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, SolutionFile)))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException($"{SolutionFile} not found above {AppContext.BaseDirectory}");
    }
}
