using System.Text.RegularExpressions;
using Api.Features.Orders;
using Infrastructure.Persistence.Entities;

namespace Api.UnitTests;

/// <summary>
/// WA-4, criterion 30 (VS-004 R3): the status choices and the filter query keys of the Angular screen equal the backend
/// vocabulary. The test reads <c>frontend/src/app/features/orders/models.ts</c>; each constant sits on one line there.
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

    private static List<string> ReadQuotedValues(string constantName)
    {
        var path = Path.Combine(FindRepositoryRoot(), ModelsRelativePath);
        Assert.True(File.Exists(path), $"{ModelsRelativePath} not found under the repository root");

        var line = File.ReadLines(path).FirstOrDefault(l => l.StartsWith($"export const {constantName} =", StringComparison.Ordinal));
        Assert.True(line is not null, $"{ModelsRelativePath} has no single-line 'export const {constantName} =' declaration");

        return Regex.Matches(line, "'([^']*)'").Select(m => m.Groups[1].Value).ToList();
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
