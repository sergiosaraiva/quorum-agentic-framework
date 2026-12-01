using System.Collections.Concurrent;
using System.Diagnostics.Metrics;
using System.Net;
using System.Net.Http.Json;
using Api.Features.Orders;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Console;
using Microsoft.Extensions.Options;

namespace Api.IntegrationTests;

/// <summary>One captured log call: category, rendered message, state and the scopes active at the time, as text.</summary>
public sealed record CapturedLog(
    string Category, string Message, IReadOnlyList<KeyValuePair<string, object?>> State, IReadOnlyList<string> Scopes, string? Exception)
{
    /// <summary>Every text a log backend could receive from this call.</summary>
    public IEnumerable<string> Texts =>
        State.Select(p => $"{p.Key}={p.Value}").Concat(Scopes).Append(Message).Append(Exception ?? string.Empty);
}

/// <summary>Keeps what the host logs under its configured filters, including scope values.</summary>
public sealed class CapturingLoggerProvider : ILoggerProvider, ISupportExternalScope
{
    private readonly ConcurrentQueue<CapturedLog> _entries = new();
    private IExternalScopeProvider _scopes = new LoggerExternalScopeProvider();

    public IReadOnlyList<CapturedLog> Entries => [.. _entries];

    public ILogger CreateLogger(string categoryName) => new CapturingLogger(this, categoryName);

    public void SetScopeProvider(IExternalScopeProvider scopeProvider) => _scopes = scopeProvider;

    public void Dispose()
    {
    }

    private static IEnumerable<string> Describe(object? value) =>
        value is IEnumerable<KeyValuePair<string, object>> pairs
            ? pairs.Select(p => $"{p.Key}={p.Value}")
            : [value?.ToString() ?? string.Empty];

    private sealed class CapturingLogger(CapturingLoggerProvider owner, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => owner._scopes.Push(state);

        public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            var scopes = new List<string>();
            owner._scopes.ForEachScope((scope, list) => list.AddRange(Describe(scope)), scopes);
            var pairs = state is IEnumerable<KeyValuePair<string, object?>> values ? values.ToList() : [];
            owner._entries.Enqueue(new CapturedLog(category, formatter(state, exception), pairs, scopes, exception?.ToString()));
        }
    }
}

/// <summary>The shared host with a capturing logger beside the configured ones; log levels are the shipped ones.</summary>
public sealed class CapturingLogsApiFactory : ApiFactory
{
    public CapturingLoggerProvider Logs { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddSingleton<ILoggerProvider>(Logs));
    }
}

/// <summary>VS-001 criteria 47-50 (TQ-031): JSON logs with scopes, the create log, no personal data in logs, built-in meters.</summary>
public class ObservabilityTests(CapturingLogsApiFactory factory) : IClassFixture<CapturingLogsApiFactory>
{
    private static readonly TimeSpan MeasurementTimeout = TimeSpan.FromSeconds(30);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private HttpClient ClientFor(string user)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.UserHeader, user);
        return client;
    }

    /// <summary>Logs written by the product's own categories (not the framework's, not the test host's).</summary>
    private List<CapturedLog> ApplicationLogs() => factory.Logs.Entries
        .Where(e => e.Category.StartsWith("Api.", StringComparison.Ordinal)
                    && !e.Category.StartsWith("Api.IntegrationTests.", StringComparison.Ordinal))
        .ToList();

    [Fact]
    public void ConsoleLogging_IsJsonAndIncludesScopes()
    {
        var console = factory.Services.GetRequiredService<IOptionsMonitor<ConsoleLoggerOptions>>().CurrentValue;
        var json = factory.Services.GetRequiredService<IOptionsMonitor<JsonConsoleFormatterOptions>>().CurrentValue;

        Assert.Equal(ConsoleFormatterNames.Json, console.FormatterName);
        Assert.True(json.IncludeScopes);
    }

    [Fact]
    public async Task Create_Successful_WritesOneStructuredApplicationLogWithTheOrderId()
    {
        var before = ApplicationLogs().Count;

        var response = await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 10m, "EUR"), Ct);
        var created = await response.Content.ReadFromJsonAsync<OrderResponse>(Ct);
        Assert.NotNull(created);

        var log = Assert.Single(ApplicationLogs().Skip(before));
        Assert.Equal(typeof(OrdersService).FullName, log.Category);
        Assert.Equal(created.Id, Assert.Single(log.State, p => p.Key == "OrderId").Value);
        // The order id is the only value; the other state entry is the message template.
        Assert.Equal(["OrderId", "{OriginalFormat}"], log.State.Select(p => p.Key));
        Assert.Equal($"Order {created.Id} created.", log.Message);
    }

    [Theory]
    [InlineData(null, "{\"customerName\":\"\",\"totalAmount\":0,\"currency\":\"EUR\"}", HttpStatusCode.BadRequest)]
    [InlineData(null, "{not json", HttpStatusCode.BadRequest)]
    [InlineData(ApiFactory.NoSubjectClaim, "{}", HttpStatusCode.Forbidden)]
    public async Task Create_Rejected_WritesNoApplicationLog(string? subjectClaim, string body, HttpStatusCode expected)
    {
        var client = factory.CreateClient();
        if (subjectClaim is not null)
        {
            client.DefaultRequestHeaders.Add(ApiFactory.SubjectClaimHeader, subjectClaim);
        }

        var before = ApplicationLogs().Count;

        var response = await client.PostAsync("/api/orders", new StringContent(body, System.Text.Encoding.UTF8, "application/json"), Ct);

        Assert.Equal(expected, response.StatusCode);
        Assert.Empty(ApplicationLogs().Skip(before));
    }

    // OD-012 (the name) and BQ-018 (the subject id), criterion 49: messages, state values, scope values and exception text.
    [Fact]
    public async Task CreateAndNameSearch_LogNeitherTheCustomerNameNorTheSubjectId()
    {
        var name = $"zzname{Guid.NewGuid():N}";
        var subject = $"zzsubject{Guid.NewGuid():N}";
        var client = ClientFor(subject);

        var created = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 10m, "EUR"), Ct);
        var rejected = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 0m, "EUR"), Ct);
        var found = await client.GetAsync($"/api/orders?customerName={name}", Ct);

        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal(HttpStatusCode.OK, found.StatusCode);
        var entries = factory.Logs.Entries;
        // The capture saw both the database commands of these requests and their request scopes.
        Assert.Contains(entries, e => e.Category == "Microsoft.EntityFrameworkCore.Database.Command");
        Assert.Contains(entries.SelectMany(e => e.Scopes), s => s.StartsWith("RequestPath=/api/orders", StringComparison.Ordinal));
        var texts = entries.SelectMany(e => e.Texts).ToList();
        Assert.DoesNotContain(texts, t => t.Contains(name, StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(texts, t => t.Contains(subject, StringComparison.OrdinalIgnoreCase));
    }

    // TQ-031, criterion 50 (probe P-7): the built-in request duration histogram, tagged with route and status.
    [Fact]
    public async Task RefusedAndFailedRequests_AreCountedByTheBuiltInMeterWithRouteAndStatus()
    {
        await using var host = new TinyLimitsApiFactory();
        await host.InitializeAsync();
        var meterFactory = host.Services.GetRequiredService<IMeterFactory>();
        var tooMany = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var failed = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var listener = new MeterListener
        {
            InstrumentPublished = (instrument, meterListener) =>
            {
                // The scope check keeps out the measurements of hosts that other test classes run in parallel.
                if (instrument.Meter.Name == "Microsoft.AspNetCore.Hosting" && instrument.Name == "http.server.request.duration"
                    && ReferenceEquals(instrument.Meter.Scope, meterFactory))
                {
                    meterListener.EnableMeasurementEvents(instrument);
                }
            },
        };
        listener.SetMeasurementEventCallback<double>((_, _, tags, _) =>
        {
            string? route = null;
            object? status = null;
            foreach (var tag in tags)
            {
                route = tag.Key == "http.route" ? tag.Value as string : route;
                status = tag.Key == "http.response.status_code" ? tag.Value : status;
            }

            if (status is StatusCodes.Status429TooManyRequests)
            {
                tooMany.TrySetResult(route);
            }
            else if (status is StatusCodes.Status500InternalServerError)
            {
                failed.TrySetResult(route);
            }
        });
        listener.Start();
        var client = host.CreateClient();
        for (var i = 0; i <= TinyLimitsApiFactory.PermitLimit; i++)
        {
            await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 10m, "EUR"), Ct);
        }

        var boom = await client.GetAsync(TinyLimitsApiFactory.BoomRoute, Ct);

        Assert.Equal(HttpStatusCode.InternalServerError, boom.StatusCode);
        var createRoute = Assert.Single(host.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>(),
            e => e.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName == OrdersRateLimit.CreatePolicyName
                 && e.RoutePattern.RawText?.StartsWith("/api/orders", StringComparison.Ordinal) == true).RoutePattern.RawText;
        Assert.NotNull(createRoute);
        Assert.Equal(createRoute, await tooMany.Task.WaitAsync(MeasurementTimeout, Ct));
        Assert.Equal(TinyLimitsApiFactory.BoomRoute, await failed.Task.WaitAsync(MeasurementTimeout, Ct));
    }
}
