using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Api.Common;
using Api.Features.Orders;
using Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Api.IntegrationTests;

/// <summary>TQ-007 (OD-018) and TQ-028: per-user limits of list and create, and the database command timeout, from Options.</summary>
public class RateLimitAndTimeoutTests(TinyLimitsApiFactory factory) : IClassFixture<TinyLimitsApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private HttpClient ClientFor(string user)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.UserHeader, user);
        return client;
    }

    [Fact]
    public async Task List_BeyondPermitLimit_Returns429ProblemDetailsWithRetryAfter()
    {
        var client = ClientFor($"limit-{Guid.NewGuid():N}");

        for (var i = 0; i < TinyLimitsApiFactory.PermitLimit; i++)
        {
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/orders", Ct)).StatusCode);
        }

        var limited = await client.GetAsync("/api/orders", Ct);

        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Equal("application/problem+json", limited.Content.Headers.ContentType?.MediaType);
        var delta = limited.Headers.RetryAfter?.Delta;
        Assert.NotNull(delta);
        Assert.True(delta > TimeSpan.Zero && delta <= TimeSpan.FromSeconds(TinyLimitsApiFactory.WindowSeconds), delta.ToString());
        using var doc = JsonDocument.Parse(await limited.Content.ReadAsStringAsync(Ct));
        Assert.Equal(429, doc.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(OrdersRateLimit.TooManyRequestsTitle, doc.RootElement.GetProperty("title").GetString());
        // Same shape as every other problem response (written through IProblemDetailsService).
        Assert.Equal(OrdersRateLimit.TooManyRequestsType, doc.RootElement.GetProperty("type").GetString());
        Assert.False(string.IsNullOrEmpty(doc.RootElement.GetProperty("traceId").GetString()));
    }

    [Fact]
    public async Task List_LimitIsPerUser_AnotherUserIsUnaffected()
    {
        var heavy = ClientFor($"heavy-{Guid.NewGuid():N}");
        var other = ClientFor($"other-{Guid.NewGuid():N}");
        for (var i = 0; i <= TinyLimitsApiFactory.PermitLimit; i++)
        {
            await heavy.GetAsync("/api/orders", Ct);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, (await heavy.GetAsync("/api/orders", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await other.GetAsync("/api/orders", Ct)).StatusCode);
    }

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, string customerName) =>
        client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(customerName, 10m, "EUR"), Ct);

    private async Task<int> CountByNameAsync(string customerName)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Orders.CountAsync(o => o.CustomerName == customerName, Ct);
    }

    private static async Task SpendWindowAsync(Func<Task<HttpResponseMessage>> send, HttpStatusCode expected)
    {
        for (var i = 0; i < TinyLimitsApiFactory.PermitLimit; i++)
        {
            Assert.Equal(expected, (await send()).StatusCode);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, (await send()).StatusCode);
    }

    private static async Task AssertTooManyRequestsProblemAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(429, doc.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(OrdersRateLimit.TooManyRequestsTitle, doc.RootElement.GetProperty("title").GetString());
        Assert.Equal(OrdersRateLimit.TooManyRequestsType, doc.RootElement.GetProperty("type").GetString());
        Assert.False(string.IsNullOrEmpty(doc.RootElement.GetProperty("traceId").GetString()));
    }

    // TQ-028, criterion 40.
    [Fact]
    public async Task Create_BeyondPermitLimit_Returns429WithRetryAfterAndStoresNothingAndAnotherUserIsUnaffected()
    {
        var client = ClientFor($"create-limit-{Guid.NewGuid():N}");
        var name = $"limit-{Guid.NewGuid():N}";
        for (var i = 0; i < TinyLimitsApiFactory.PermitLimit; i++)
        {
            Assert.Equal(HttpStatusCode.Created, (await CreateAsync(client, name)).StatusCode);
        }

        var limited = await CreateAsync(client, name);
        var other = await CreateAsync(ClientFor($"create-other-{Guid.NewGuid():N}"), $"other-{Guid.NewGuid():N}");

        await AssertTooManyRequestsProblemAsync(limited);
        var delta = limited.Headers.RetryAfter?.Delta;
        Assert.NotNull(delta);
        Assert.True(delta > TimeSpan.Zero && delta <= TimeSpan.FromSeconds(TinyLimitsApiFactory.WindowSeconds), delta.ToString());
        Assert.Equal(TinyLimitsApiFactory.PermitLimit, await CountByNameAsync(name));
        Assert.Equal(HttpStatusCode.Created, other.StatusCode);
    }

    // POST precedence (VS-001 Design): the rate limit answers before the body cap, so an oversize body over the budget is a 429.
    [Fact]
    public async Task Create_OversizeBodyOverTheRateLimit_Returns429Not413()
    {
        var client = ClientFor($"create-precedence-{Guid.NewGuid():N}");
        await SpendWindowAsync(() => CreateAsync(client, "precedence"), HttpStatusCode.Created);
        var padding = new string(' ', new Api.Options.OrdersOptions().MaxCreateRequestBytes + 1);
        using var oversize = new StringContent($"{{\"customerName\":\"precedence\",\"totalAmount\":10,\"currency\":\"EUR\"{padding}}}", System.Text.Encoding.UTF8, "application/json");

        var response = await client.PostAsync("/api/orders", oversize, Ct);

        await AssertTooManyRequestsProblemAsync(response);
    }

    // A caller whose Accept excludes JSON still gets the 429, bare: the problem writer finds no match and must not throw (a 500).
    [Fact]
    public async Task Create_BeyondPermitLimit_WithAnAcceptThatExcludesJson_Returns429NotServerError()
    {
        var client = ClientFor($"create-accept-window-{Guid.NewGuid():N}");
        client.DefaultRequestHeaders.Accept.ParseAdd("text/plain");
        await SpendWindowAsync(() => CreateAsync(client, "accept"), HttpStatusCode.Created);

        var limited = await CreateAsync(client, "accept");

        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.NotNull(limited.Headers.RetryAfter?.Delta);
        Assert.Empty(await limited.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Create_ConcurrentRequestsOverTheLimit_WithAnAcceptThatExcludesJson_Returns429NotServerError()
    {
        var user = $"create-accept-conc-{Guid.NewGuid():N}";
        var gate = factory.CreateHold(user);
        var held = ClientFor(user).PostAsync(TinyLimitsApiFactory.HoldCreateRoute, null, Ct);
        await gate.Entered;
        var client = ClientFor(user);
        client.DefaultRequestHeaders.Accept.ParseAdd("text/plain");

        var over = await CreateAsync(client, "accept");
        gate.Release();

        Assert.Equal(HttpStatusCode.TooManyRequests, over.StatusCode);
        Assert.Null(over.Headers.RetryAfter);
        Assert.Equal(HttpStatusCode.OK, (await held).StatusCode);
    }

    // TQ-028 (OD-029), criterion 41.
    [Fact]
    public async Task Create_ConcurrentRequestsOverTheLimit_Returns429WithoutRetryAfterAndStoresNothing()
    {
        var user = $"create-conc-{Guid.NewGuid():N}";
        var name = $"conc-{Guid.NewGuid():N}";
        var gate = factory.CreateHold(user);
        var held = ClientFor(user).PostAsync(TinyLimitsApiFactory.HoldCreateRoute, null, Ct);
        await gate.Entered;

        var over = await CreateAsync(ClientFor(user), name);
        var other = await CreateAsync(ClientFor($"create-conc-other-{Guid.NewGuid():N}"), $"other-{Guid.NewGuid():N}");
        gate.Release();

        await AssertTooManyRequestsProblemAsync(over);
        Assert.Null(over.Headers.RetryAfter);
        Assert.Equal(0, await CountByNameAsync(name));
        Assert.Equal(HttpStatusCode.Created, other.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await held).StatusCode);
    }

    // TQ-028, criterion 42: the two policies count separately, in both directions.
    [Fact]
    public async Task CreateBudgetUsedUp_ListIsStillServed()
    {
        var client = ClientFor($"sep-create-{Guid.NewGuid():N}");
        await SpendWindowAsync(() => CreateAsync(client, "separate"), HttpStatusCode.Created);

        var list = await client.GetAsync("/api/orders", Ct);

        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
    }

    [Fact]
    public async Task ListBudgetUsedUp_CreateIsStillServed()
    {
        var client = ClientFor($"sep-list-{Guid.NewGuid():N}");
        await SpendWindowAsync(() => client.GetAsync("/api/orders", Ct), HttpStatusCode.OK);

        var create = await CreateAsync(client, "separate");

        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
    }

    [Fact]
    public async Task CreateSlotsUsedUp_ListIsStillServed()
    {
        var user = $"slot-create-{Guid.NewGuid():N}";
        var gate = factory.CreateHold(user);
        var held = ClientFor(user).PostAsync(TinyLimitsApiFactory.HoldCreateRoute, null, Ct);
        await gate.Entered;

        var list = await ClientFor(user).GetAsync("/api/orders", Ct);
        gate.Release();

        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await held).StatusCode);
    }

    [Fact]
    public async Task ListSlotsUsedUp_CreateIsStillServed()
    {
        var user = $"slot-list-{Guid.NewGuid():N}";
        var gate = factory.ListHold(user);
        var held = ClientFor(user).GetAsync(TinyLimitsApiFactory.HoldRoute, Ct);
        await gate.Entered;

        var create = await CreateAsync(ClientFor(user), "separate");
        gate.Release();

        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await held).StatusCode);
    }

    // Criterion 43: neither limit of either policy applies to a read by id.
    [Fact]
    public async Task OtherOrdersEndpoints_AreNotRateLimitedByTheListPolicy()
    {
        var client = ClientFor($"byid-{Guid.NewGuid():N}");
        for (var i = 0; i <= TinyLimitsApiFactory.PermitLimit + 1; i++)
        {
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/orders/{Guid.NewGuid()}", Ct)).StatusCode);
        }

        // The reads spent neither budget, and they are still served when both budgets are used up.
        await SpendWindowAsync(() => CreateAsync(client, "by-id"), HttpStatusCode.Created);
        await SpendWindowAsync(() => client.GetAsync("/api/orders", Ct), HttpStatusCode.OK);

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/orders/{Guid.NewGuid()}", Ct)).StatusCode);
    }

    [Fact]
    public async Task List_Anonymous_Returns401NotRateLimited()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.AnonymousHeader, "1");

        for (var i = 0; i <= TinyLimitsApiFactory.PermitLimit + 1; i++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/orders", Ct)).StatusCode);
        }
    }

    [Fact]
    public async Task Database_CommandTimeoutFromOptions_IsAppliedToTheContext()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.Equal(1, db.Database.GetCommandTimeout());

        // The timeout is enforced by the real server: a command that outlives it fails instead of hanging.
        var ex = await Assert.ThrowsAnyAsync<Exception>(() => db.Database.ExecuteSqlRawAsync("SELECT pg_sleep(5)", Ct));
        Assert.True(ex is NpgsqlException || ex.InnerException is NpgsqlException || ex is TimeoutException, ex.GetType().Name);
    }

    // TQ-015 (OD-025): a command timeout is a 503 problem response with fixed text; any other exception stays a 500.
    [Fact]
    public async Task CommandTimeout_Returns503ProblemDetailsWithFixedTextAndNoExceptionText()
    {
        var response = await factory.CreateClient().GetAsync(TinyLimitsApiFactory.SlowRoute, Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var text = await response.Content.ReadAsStringAsync(Ct);
        using var doc = JsonDocument.Parse(text);
        Assert.Equal(503, doc.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(DatabaseTimeoutProblem.Title, doc.RootElement.GetProperty("title").GetString());
        Assert.Equal(DatabaseTimeoutProblem.Detail, doc.RootElement.GetProperty("detail").GetString());
        Assert.Equal(DatabaseTimeoutProblem.Type, doc.RootElement.GetProperty("type").GetString());
        Assert.Equal(TinyLimitsApiFactory.RetryAfterSeconds, (int)response.Headers.RetryAfter!.Delta!.Value.TotalSeconds);
        Assert.False(string.IsNullOrEmpty(doc.RootElement.GetProperty("traceId").GetString()));
        foreach (var leak in new[] { "pg_sleep", "Npgsql", "TimeoutException", "57014", "Exception", "   at " })
        {
            Assert.DoesNotContain(leak, text, StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task OtherException_StillReturns500WithoutExceptionText()
    {
        var response = await factory.CreateClient().GetAsync(TinyLimitsApiFactory.BoomRoute, Ct);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var text = await response.Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain(TinyLimitsApiFactory.BoomMessage, text, StringComparison.Ordinal);
        Assert.DoesNotContain(DatabaseTimeoutProblem.Detail, text, StringComparison.Ordinal);
        Assert.Null(response.Headers.RetryAfter);
    }

    // OD-029: a per-user cap on requests in flight on the list policy; the over-limit request is a 429 problem response.
    [Fact]
    public async Task List_ConcurrentRequestsOverTheLimit_Returns429AndOtherUsersAreUnaffected()
    {
        var user = $"conc-{Guid.NewGuid():N}";
        var gate = factory.ListHold(user);
        var first = ClientFor(user).GetAsync(TinyLimitsApiFactory.HoldRoute, Ct);
        await gate.Entered;

        var over = await ClientFor(user).GetAsync("/api/orders", Ct);
        var other = await ClientFor($"conc-other-{Guid.NewGuid():N}").GetAsync("/api/orders", Ct);
        gate.Release();
        var held = await first;
        var after = await ClientFor(user).GetAsync("/api/orders", Ct);

        Assert.Equal(HttpStatusCode.TooManyRequests, over.StatusCode);
        Assert.Equal("application/problem+json", over.Content.Headers.ContentType?.MediaType);
        using var doc = JsonDocument.Parse(await over.Content.ReadAsStringAsync(Ct));
        Assert.Equal(429, doc.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(OrdersRateLimit.TooManyRequestsTitle, doc.RootElement.GetProperty("title").GetString());
        Assert.Equal(OrdersRateLimit.TooManyRequestsType, doc.RootElement.GetProperty("type").GetString());
        Assert.False(string.IsNullOrEmpty(doc.RootElement.GetProperty("traceId").GetString()));
        Assert.Equal(HttpStatusCode.OK, other.StatusCode);
        Assert.Equal(HttpStatusCode.OK, held.StatusCode);
        // The slot is free again once the first request ends.
        Assert.Equal(HttpStatusCode.OK, after.StatusCode);
    }

    // TQ-034 (OD-026, OD-029), criterion 66: unlimited requests and the shared bucket of claimless callers never share a
    // concurrency partition. The limiter keeps the partition it created first, so each order runs on its own host.
    [Theory]
    [InlineData("/health/live", HttpStatusCode.OK)]
    [InlineData("/api/orders/00000000-0000-0000-0000-000000000001", HttpStatusCode.NotFound)]
    public async Task ClaimlessList_AfterAnUnlimitedRequestWasServedFirst_IsStillConcurrencyLimited(string unlimitedRoute, HttpStatusCode expected)
    {
        await using var host = new TinyLimitsApiFactory();
        await host.InitializeAsync();
        var user = $"claimless-{Guid.NewGuid():N}";
        Assert.Equal(expected, (await Claimless(host, user).GetAsync(unlimitedRoute, Ct)).StatusCode);
        var gate = host.ListHold(user);
        var held = Claimless(host, user).GetAsync(TinyLimitsApiFactory.HoldRoute, Ct);
        await gate.Entered;

        var over = await Claimless(host, user).GetAsync("/api/orders", Ct);
        gate.Release();

        Assert.Equal(HttpStatusCode.TooManyRequests, over.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await held).StatusCode);
    }

    [Fact]
    public async Task UnlimitedRequests_WhileClaimlessListRequestsAreHeldFirst_AreStillServed()
    {
        await using var host = new TinyLimitsApiFactory();
        await host.InitializeAsync();
        var user = $"claimless-{Guid.NewGuid():N}";
        var gate = host.ListHold(user);
        // The first request of this host: the claimless caller's limiter is created before any unlimited request.
        var held = Claimless(host, user).GetAsync(TinyLimitsApiFactory.HoldRoute, Ct);
        await gate.Entered;

        var health = await Claimless(host, user).GetAsync("/health/live", Ct);
        var byId = await Claimless(host, user).GetAsync($"/api/orders/{Guid.NewGuid()}", Ct);
        var over = await Claimless(host, user).GetAsync("/api/orders", Ct);
        gate.Release();

        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, byId.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, over.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await held).StatusCode);
    }

    private static HttpClient Claimless(TinyLimitsApiFactory host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.UserHeader, user);
        client.DefaultRequestHeaders.Add(ApiFactory.SubjectClaimHeader, ApiFactory.NoSubjectClaim);
        return client;
    }

    [Fact]
    public async Task OtherOrdersEndpointsAreNotLimitedByConcurrency()
    {
        var user = $"conc-byid-{Guid.NewGuid():N}";
        var other = ClientFor(user);
        var listGate = factory.ListHold(user);
        var createGate = factory.CreateHold(user);
        var heldList = ClientFor(user).GetAsync(TinyLimitsApiFactory.HoldRoute, Ct);
        var heldCreate = ClientFor(user).PostAsync(TinyLimitsApiFactory.HoldCreateRoute, null, Ct);
        await listGate.Entered;
        await createGate.Entered;

        // Criterion 43: with the user's list slot and create slot both taken, reads by id are still served.
        var many = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => other.GetAsync($"/api/orders/{Guid.NewGuid()}", Ct)));
        listGate.Release();
        createGate.Release();

        Assert.All(many, r => Assert.Equal(HttpStatusCode.NotFound, r.StatusCode));
        Assert.Equal(HttpStatusCode.OK, (await heldList).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await heldCreate).StatusCode);
    }
}
