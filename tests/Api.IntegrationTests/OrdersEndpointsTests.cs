using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Api.Features.Orders;
using Api.Options;
using Infrastructure.Persistence;
using Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Api.IntegrationTests;

public class OrdersEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Currency = "EUR";

    [Fact]
    public async Task Create_ValidRequest_ReturnsCreatedAndIsReadable()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 125.50m, Currency), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<OrderResponse>(TestContext.Current.CancellationToken);
        Assert.NotNull(created);
        var fetched = await client.GetFromJsonAsync<OrderResponse>($"/api/orders/{created.Id}", TestContext.Current.CancellationToken);
        Assert.Equal("Acme Ltd", fetched?.CustomerName);
        Assert.Equal(OrderStatuses.Draft, fetched?.Status);
    }

    [Fact]
    public async Task Create_InvalidAmount_ReturnsValidationProblem()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 0m, Currency), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task List_WithoutCredentials_ReturnsUnauthorized()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.AnonymousHeader, "1");

        var response = await client.GetAsync("/api/orders", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task HealthLive_WithoutCredentials_ReturnsOk()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.AnonymousHeader, "1");

        var response = await client.GetAsync("/health/live", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithoutCredentials_ReturnsUnauthorized()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.AnonymousHeader, "1");

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 10m, Currency), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetById_WithoutCredentials_ReturnsUnauthorized()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.AnonymousHeader, "1");

        var response = await client.GetAsync($"/api/orders/{Guid.NewGuid()}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Create_CustomerNameOf201Characters_ReturnsValidationProblem()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(new string('x', 201), 10m, Currency), TestContext.Current.CancellationToken);

        await AssertOnlyErrorKeyAsync(response, "customerName");
    }

    [Fact]
    public async Task List_PageAtMaxPageNumber_ReturnsEmptyPageNotServerError()
    {
        var client = factory.CreateClient();
        var max = factory.Services.GetRequiredService<IOptions<OrdersOptions>>().Value;

        // The largest accepted offset: (MaxPageNumber - 1) * MaxPageSize (TQ-015, OD-025). Above the cap is a 400, see OrdersListParsingTests.
        var response = await client.GetAsync($"/api/orders?page={max.MaxPageNumber}&pageSize={max.MaxPageSize}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task HealthReady_WithDatabase_ReturnsOk()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.AnonymousHeader, "1");

        var response = await client.GetAsync("/health/ready", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("10.001")]
    [InlineData("0.015")]
    public async Task Create_MoreThanTwoDecimalPlaces_ReturnsValidationProblem(string amount)
    {
        var client = factory.CreateClient();
        var body = new StringContent($"{{\"customerName\":\"Acme Ltd\",\"totalAmount\":{amount},\"currency\":\"{Currency}\"}}", System.Text.Encoding.UTF8, "application/json");

        var response = await client.PostAsync("/api/orders", body, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var text = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Contains("\"totalAmount\"", text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Create_InvalidRequest_ErrorKeysAreExactlyTheCamelCaseMemberNames()
    {
        var client = factory.CreateClient();
        var body = new StringContent("{\"customerName\":\"\",\"totalAmount\":0,\"currency\":\"EUR\"}", System.Text.Encoding.UTF8, "application/json");

        var response = await client.PostAsync("/api/orders", body, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var doc = System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var keys = doc.RootElement.GetProperty("errors").EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["customerName", "totalAmount"], keys);
    }

    // TQ-009 (OD-020): PostgreSQL rejects 0x00 in text; the create path answers 400 in the same shape, never a 500.
    [Theory]
    [InlineData("\u0000")]
    [InlineData("Ac\u0000me")]
    public async Task Create_CustomerNameWithNul_ReturnsValidationProblemKeyedCustomerName(string name)
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 10m, Currency), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var doc = System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var errors = doc.RootElement.GetProperty("errors");
        Assert.Equal(["customerName"], errors.EnumerateObject().Select(p => p.Name).ToList());
        Assert.Equal("The field CustomerName must not contain the NUL character.", errors.GetProperty("customerName")[0].GetString());
    }

    // BQ-006 (OD-011): the named policy seam: every orders endpoint carries the policy, not a bare RequireAuthorization().
    [Fact]
    public void OrdersEndpoints_AllCarryTheNamedOrdersPolicy()
    {
        var endpoints = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText?.StartsWith("/api/orders", StringComparison.Ordinal) == true)
            .ToList();

        Assert.NotEmpty(endpoints);
        foreach (var endpoint in endpoints)
        {
            Assert.Contains(endpoint.Metadata.GetOrderedMetadata<IAuthorizeData>(), a => a.Policy == OrdersAuthorization.PolicyName);
        }
    }

    [Fact]
    public async Task OrdersPolicy_IsRegisteredAndRequiresAnAuthenticatedUser()
    {
        var provider = factory.Services.GetRequiredService<IAuthorizationPolicyProvider>();

        var policy = await provider.GetPolicyAsync(OrdersAuthorization.PolicyName);

        Assert.NotNull(policy);
        Assert.Contains(policy.Requirements, r => r is DenyAnonymousAuthorizationRequirement);
    }

    [Fact]
    public async Task List_Authenticated_ReturnsOk()
    {
        var response = await factory.CreateClient().GetAsync("/api/orders", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Create_TwoDecimalPlaces_ResponseEqualsStoredValue()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 10.25m, Currency), TestContext.Current.CancellationToken);
        var created = await response.Content.ReadFromJsonAsync<OrderResponse>(TestContext.Current.CancellationToken);
        var fetched = await client.GetFromJsonAsync<OrderResponse>($"/api/orders/{created!.Id}", TestContext.Current.CancellationToken);

        Assert.Equal(created.TotalAmount, fetched!.TotalAmount);
    }

    [Fact]
    public async Task List_Ok_HasCacheControlNoStore()
    {
        // TQ-025 (SEC-001): a page of orders and its URL are not kept by a browser or proxy cache.
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/orders?page=1", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task List_InvalidFilter_HasCacheControlNoStore()
    {
        // TQ-025 (SEC-001): a 400 validation problem, produced inside the group's filter chain, carries the header too.
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/orders?status=PAID", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Create_Created_HasCacheControlNoStore()
    {
        // TQ-025 (SEC-001): the group filter covers the 201 that echoes the customer name.
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest("Acme Ltd", 10m, Currency), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task GetById_Unknown_ReturnsNotFoundWithCacheControlNoStore()
    {
        // TQ-025 (SEC-001): the 404 is produced by the handler, inside the group filter chain.
        var client = factory.CreateClient();

        var response = await client.GetAsync($"/api/orders/{Guid.NewGuid()}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    // VS-001 R2: currency (BQ-017) and creator (BQ-018).

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static string UniqueName() => $"r2-{Guid.NewGuid():N}";

    private static StringContent Json(string body) => new(body, System.Text.Encoding.UTF8, "application/json");

    private HttpClient ClientAs(string user, string? subjectClaim = null)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiFactory.UserHeader, user);
        if (subjectClaim is not null)
        {
            client.DefaultRequestHeaders.Add(ApiFactory.SubjectClaimHeader, subjectClaim);
        }

        return client;
    }

    private async Task<int> CountByNameAsync(string customerName)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Orders.CountAsync(o => o.CustomerName == customerName, Ct);
    }

    private async Task<string> CreatedByOfAsync(Guid id)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Orders.AsNoTracking().Where(o => o.Id == id).Select(o => o.CreatedBy).SingleAsync(Ct);
    }

    private static async Task<OrderResponse> ReadCreatedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<OrderResponse>(Ct);
        Assert.NotNull(created);
        return created;
    }

    private static async Task AssertOnlyCurrencyErrorAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(["currency"], doc.RootElement.GetProperty("errors").EnumerateObject().Select(p => p.Name).ToList());
    }

    [Theory]
    [InlineData("")]
    [InlineData(",\"currency\":null")]
    [InlineData(",\"currency\":\"\"")]
    public async Task Create_CurrencyMissingNullOrEmpty_ReturnsValidationProblemKeyedCurrencyAndStoresNothing(string currencyMember)
    {
        var name = UniqueName();

        var response = await factory.CreateClient().PostAsync(
            "/api/orders", Json($"{{\"customerName\":\"{name}\",\"totalAmount\":10{currencyMember}}}"), Ct);

        await AssertOnlyCurrencyErrorAsync(response);
        Assert.Equal(0, await CountByNameAsync(name));
    }

    [Theory]
    [InlineData("eur")]
    [InlineData("EU")]
    [InlineData("EURO")]
    [InlineData("E1R")]
    [InlineData(" EUR")]
    [InlineData("EUR ")]
    [InlineData("\u00c9UR")]
    [InlineData("EUR\n")]
    public async Task Create_CurrencyNotThreeUppercaseLetters_ReturnsValidationProblemKeyedCurrencyAndStoresNothing(string currency)
    {
        var name = UniqueName();

        var response = await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 10m, currency), Ct);

        await AssertOnlyCurrencyErrorAsync(response);
        Assert.Equal(0, await CountByNameAsync(name));
    }

    [Fact]
    public async Task Create_ThreeLettersThatAreNoIsoCode_IsAccepted()
    {
        // BQ-017 (OD-038): the shape is checked, membership in ISO 4217 is not.
        var response = await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, "ZZZ"), Ct);

        Assert.Equal("ZZZ", (await ReadCreatedAsync(response)).Currency);
    }

    [Fact]
    public async Task Create_Currency_IsReturnedUnchangedByCreateGetAndList()
    {
        var client = factory.CreateClient();
        var name = UniqueName();

        var created = await ReadCreatedAsync(await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 10m, "CHF"), Ct));
        var fetched = await client.GetFromJsonAsync<OrderResponse>($"/api/orders/{created.Id}", Ct);
        var listed = await client.GetFromJsonAsync<PagedResponse<OrderResponse>>($"/api/orders?customerName={name}", Ct);

        Assert.Equal("CHF", created.Currency);
        Assert.Equal("CHF", fetched?.Currency);
        Assert.Equal("CHF", Assert.Single(listed!.Items).Currency);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(ApiFactory.SubOnlySubjectClaim)]
    public async Task Create_TokenWithASubjectClaim_StoresItAsCreatedBy(string? subjectClaim)
    {
        // null: the test principal carries NameIdentifier only; "sub": it carries sub only (OD-026).
        var user = $"creator-{Guid.NewGuid():N}";

        var created = await ReadCreatedAsync(
            await ClientAs(user, subjectClaim).PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct));

        Assert.Equal(user, await CreatedByOfAsync(created.Id));
    }

    [Fact]
    public async Task Create_BodyWithCreatedBy_IsIgnoredInFavourOfTheToken()
    {
        var user = $"creator-{Guid.NewGuid():N}";
        var body = Json($"{{\"customerName\":\"{UniqueName()}\",\"totalAmount\":10,\"currency\":\"EUR\",\"createdBy\":\"someone-else\"}}");

        var created = await ReadCreatedAsync(await ClientAs(user).PostAsync("/api/orders", body, Ct));

        Assert.Equal(user, await CreatedByOfAsync(created.Id));
    }

    [Fact]
    public async Task CreateGetAndList_Responses_CarryNoCreator()
    {
        var user = $"creator-{Guid.NewGuid():N}";
        var client = ClientAs(user);
        var name = UniqueName();
        string[] fields = ["createdAt", "currency", "customerName", "id", "status", "totalAmount"];

        var createResponse = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 10m, Currency), Ct);
        var createText = await createResponse.Content.ReadAsStringAsync(Ct);
        using var created = JsonDocument.Parse(createText);
        var getText = await client.GetStringAsync($"/api/orders/{created.RootElement.GetProperty("id").GetGuid()}", Ct);
        var listText = await client.GetStringAsync($"/api/orders?customerName={name}", Ct);
        using var fetched = JsonDocument.Parse(getText);
        using var listed = JsonDocument.Parse(listText);

        // Exact member sets, so a creator under any name fails; and the subject id appears nowhere in the text.
        foreach (var order in new[] { created.RootElement, fetched.RootElement, Assert.Single(listed.RootElement.GetProperty("items").EnumerateArray()) })
        {
            Assert.Equal(fields, order.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
        }

        Assert.All(new[] { createText, getText, listText }, text => Assert.DoesNotContain(user, text, StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(ApiFactory.NoSubjectClaim, 10)]
    [InlineData(null, Order.CreatedByMaxLength + 1)]
    [InlineData(ApiFactory.SubOnlySubjectClaim, Order.CreatedByMaxLength + 1)]
    public async Task Create_NoUsableSubjectClaim_ReturnsForbiddenAndStoresNothing(string? subjectClaim, int userLength)
    {
        var name = UniqueName();

        var response = await ClientAs(new string('u', userLength), subjectClaim)
            .PostAsJsonAsync("/api/orders", new CreateOrderRequest(name, 10m, Currency), Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(0, await CountByNameAsync(name));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(ApiFactory.SubOnlySubjectClaim)]
    public async Task Create_SubjectIdAtTheColumnLength_IsStored(string? subjectClaim)
    {
        var user = new string('u', Order.CreatedByMaxLength);

        var created = await ReadCreatedAsync(
            await ClientAs(user, subjectClaim).PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct));

        Assert.Equal(user, await CreatedByOfAsync(created.Id));
    }

    [Theory]
    [InlineData("{\"customerName\":\"\",\"totalAmount\":0}")]
    [InlineData("{not json")]
    public async Task Create_NoSubjectClaimAndAnUnusableBody_IsRefusedWithForbiddenBeforeTheBody(string body)
    {
        // VS-001 POST precedence: 403 comes before any 400, so the authorization middleware answers, not the handler.
        var response = await ClientAs("claimless", ApiFactory.NoSubjectClaim).PostAsync("/api/orders", Json(body), Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task ListAndGet_TokenWithoutASubjectClaim_StayAvailable()
    {
        var created = await ReadCreatedAsync(
            await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct));
        var claimless = ClientAs("claimless", ApiFactory.NoSubjectClaim);

        Assert.Equal(HttpStatusCode.OK, (await claimless.GetAsync("/api/orders", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await claimless.GetAsync($"/api/orders/{created.Id}", Ct)).StatusCode);
    }

    // VS-001 R3: behaviour built in R1 (criteria 2-22) and trim-then-validate (criterion 39, TQ-027).

    private Task<HttpResponseMessage> PostRawAsync(string body) => factory.CreateClient().PostAsync("/api/orders", Json(body), Ct);

    private static string Body(string customerNameJson, string totalAmount = "10") =>
        $"{{\"customerName\":{customerNameJson},\"totalAmount\":{totalAmount},\"currency\":\"{Currency}\"}}";

    private static async Task AssertOnlyErrorKeyAsync(HttpResponseMessage response, string key)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal([key], doc.RootElement.GetProperty("errors").EnumerateObject().Select(p => p.Name).ToList());
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    /// <summary>A clock value with a non-zero 100 ns digit, which PostgreSQL's microsecond timestamps cannot hold.</summary>
    private static readonly DateTimeOffset SubMicrosecondNow = new DateTimeOffset(2026, 3, 14, 9, 26, 53, TimeSpan.Zero).AddTicks(1_234_567);

    private static readonly DateTimeOffset StoredNow = new DateTimeOffset(2026, 3, 14, 9, 26, 53, TimeSpan.Zero).AddTicks(1_234_560);

    private WebApplicationFactory<Program> WithFixedClock() => factory.WithWebHostBuilder(builder =>
        builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(new FixedTimeProvider(SubMicrosecondNow))));

    [Fact]
    public async Task Create_Created_HasLocationOfTheNewOrder()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct);

        var created = await ReadCreatedAsync(response);
        Assert.Equal($"/api/orders/{created.Id}", response.Headers.Location?.OriginalString);
    }

    [Fact]
    public async Task Create_ResponseBody_EqualsGetById_IncludingTheCreatedAtText()
    {
        await using var host = WithFixedClock();
        var client = host.CreateClient();

        var response = await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 1250.5m, Currency), Ct);
        var createdText = await response.Content.ReadAsStringAsync(Ct);
        using var createdJson = JsonDocument.Parse(createdText);
        var fetchedText = await client.GetStringAsync($"/api/orders/{createdJson.RootElement.GetProperty("id").GetGuid()}", Ct);
        using var fetchedJson = JsonDocument.Parse(fetchedText);

        Assert.Equal(
            JsonSerializer.Deserialize<OrderResponse>(createdText, JsonSerializerOptions.Web),
            JsonSerializer.Deserialize<OrderResponse>(fetchedText, JsonSerializerOptions.Web));
        Assert.Equal(
            createdJson.RootElement.GetProperty("createdAt").GetString(),
            fetchedJson.RootElement.GetProperty("createdAt").GetString());
    }

    [Fact]
    public async Task Create_Timestamps_ComeFromTheClockAndAreEqual()
    {
        await using var host = WithFixedClock();

        var created = await ReadCreatedAsync(
            await host.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct));

        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await db.Orders.AsNoTracking().SingleAsync(o => o.Id == created.Id, Ct);
        Assert.Equal(StoredNow, created.CreatedAt);
        Assert.Equal(StoredNow, stored.CreatedAt);
        Assert.Equal(StoredNow, stored.UpdatedAt);
    }

    [Fact]
    public async Task Create_BodyWithIdStatusAndCreatedAt_IgnoresThem()
    {
        var sentId = Guid.NewGuid();
        var body = $"{{\"customerName\":\"{UniqueName()}\",\"totalAmount\":10,\"currency\":\"{Currency}\","
            + $"\"id\":\"{sentId}\",\"status\":\"paid\",\"createdAt\":\"2001-01-01T00:00:00+00:00\"}}";

        var created = await ReadCreatedAsync(await PostRawAsync(body));

        Assert.NotEqual(sentId, created.Id);
        Assert.Equal(OrderStatuses.Draft, created.Status);
        Assert.True(created.CreatedAt.Year > 2001, created.CreatedAt.ToString("O"));
    }

    [Fact]
    public async Task Create_NameWithSurroundingWhitespace_IsStoredTrimmed()
    {
        var client = factory.CreateClient();
        var name = UniqueName();

        var created = await ReadCreatedAsync(
            await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest($" \t {name} \r\n", 10m, Currency), Ct));
        var fetched = await client.GetFromJsonAsync<OrderResponse>($"/api/orders/{created.Id}", Ct);

        Assert.Equal(name, created.CustomerName);
        Assert.Equal(name, fetched?.CustomerName);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(5)]
    public async Task Create_NameOf200CharactersAfterTrimming_IsAcceptedAndStoredTrimmed(int padding)
    {
        // BQ-028 (the limit) and TQ-027 (checked after trimming): the padded value is longer than the limit.
        var name = new string('x', Order.CustomerNameMaxLength);
        var pad = new string(' ', padding);

        var created = await ReadCreatedAsync(
            await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(pad + name + pad, 10m, Currency), Ct));

        Assert.Equal(name, created.CustomerName);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(5)]
    public async Task Create_NameOver200CharactersAfterTrimming_ReturnsValidationProblemKeyedCustomerName(int padding)
    {
        var pad = new string(' ', padding);
        var name = new string('x', Order.CustomerNameMaxLength + 1);

        var response = await factory.CreateClient().PostAsJsonAsync("/api/orders", new CreateOrderRequest(pad + name + pad, 10m, Currency), Ct);

        await AssertOnlyErrorKeyAsync(response, "customerName");
    }

    [Theory]
    [InlineData("{\"totalAmount\":10,\"currency\":\"EUR\"}")]
    [InlineData("{\"customerName\":null,\"totalAmount\":10,\"currency\":\"EUR\"}")]
    [InlineData("{\"customerName\":\"   \",\"totalAmount\":10,\"currency\":\"EUR\"}")]
    [InlineData("{\"customerName\":\" \\t\\r\\n\",\"totalAmount\":10,\"currency\":\"EUR\"}")]
    public async Task Create_NameMissingNullOrWhitespaceOnly_ReturnsValidationProblemKeyedCustomerName(string body)
    {
        var response = await PostRawAsync(body);

        await AssertOnlyErrorKeyAsync(response, "customerName");
    }

    // Probe P-1: a lone surrogate escape is not valid text, so the body cannot be read: a 400 from the binding, before the
    // handler (OD-016), never a 5xx. Outside Development that 400 carries no problem body and so no `customerName` key;
    // Development is pinned in BadHttpRequestMappingTests.
    [Theory]
    [InlineData("\"\\ud800\"")]
    [InlineData("\"Ac\\udc00me\"")]
    public async Task Create_CustomerNameWithALoneSurrogate_ReturnsBadRequestAndStoresNothing(string customerNameJson)
    {
        var before = await CountAllAsync();

        var response = await PostRawAsync(Body(customerNameJson));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(before, await CountAllAsync());
    }

    // The same class of client body: bytes that are not UTF-8. ByteArrayContent keeps them (StringContent would replace them).
    [Fact]
    public async Task Create_BodyWithInvalidUtf8_ReturnsBadRequestAndStoresNothing()
    {
        var before = await CountAllAsync();
        byte[] body = [.. System.Text.Encoding.UTF8.GetBytes("{\"customerName\":\"Ac"), 0xFF, .. System.Text.Encoding.UTF8.GetBytes("me\",\"totalAmount\":10,\"currency\":\"EUR\"}")];
        using var content = new ByteArrayContent(body);
        content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");

        var response = await factory.CreateClient().PostAsync("/api/orders", content, Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(before, await CountAllAsync());
    }

    // What the create form sends for a total of about 30 digits or more: a number beyond decimal, or null once it overflows to
    // Infinity. The body cannot be read, so the 400 names no field and the form shows "The order was not created." (OD-016).
    [Theory]
    [InlineData("1e+30")]
    [InlineData("null")]
    public async Task Create_TotalBeyondDecimalOrNull_ReturnsBadRequestWithoutFieldKeysAndStoresNothing(string amount)
    {
        var before = await CountAllAsync();

        var response = await PostRawAsync(Body($"\"{UniqueName()}\"", amount));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(before, await CountAllAsync());
    }

    private async Task<int> CountAllAsync()
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Orders.CountAsync(Ct);
    }

    [Theory]
    [InlineData("0.01")]
    [InlineData("1000000000")]
    public async Task Create_AmountAtABound_IsAccepted(string amount)
    {
        var response = await PostRawAsync(Body($"\"{UniqueName()}\"", amount));

        Assert.Equal(decimal.Parse(amount, System.Globalization.CultureInfo.InvariantCulture), (await ReadCreatedAsync(response)).TotalAmount);
    }

    [Theory]
    [InlineData("-0.01")]
    [InlineData("-10")]
    [InlineData("0")]
    [InlineData("1000000000.01")]
    public async Task Create_AmountOutsideTheBounds_ReturnsValidationProblemKeyedTotalAmount(string amount)
    {
        var response = await PostRawAsync(Body($"\"{UniqueName()}\"", amount));

        await AssertOnlyErrorKeyAsync(response, "totalAmount");
    }

    [Fact]
    public async Task GetById_NotAGuid_ReturnsNotFound()
    {
        var response = await factory.CreateClient().GetAsync("/api/orders/not-a-guid", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetById_Existing_HasCacheControlNoStore()
    {
        var client = factory.CreateClient();
        var created = await ReadCreatedAsync(await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct));

        var response = await client.GetAsync($"/api/orders/{created.Id}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Create_ValidationProblem_HasCacheControlNoStore()
    {
        var response = await PostRawAsync(Body("\"\""));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task List_AfterCreate_ContainsTheCreatedOrder()
    {
        var client = factory.CreateClient();
        var created = await ReadCreatedAsync(await client.PostAsJsonAsync("/api/orders", new CreateOrderRequest(UniqueName(), 10m, Currency), Ct));

        var listed = await client.GetFromJsonAsync<PagedResponse<OrderResponse>>($"/api/orders?customerName={created.CustomerName}", Ct);

        Assert.NotNull(listed);
        Assert.Equal(created.Id, Assert.Single(listed.Items).Id);
    }

    [Fact]
    public void OrdersEndpoints_OnlyCreateCarriesTheOrdersCreatePolicy()
    {
        var endpoints = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText?.StartsWith("/api/orders", StringComparison.Ordinal) == true)
            .ToList();

        var carriers = endpoints
            .Where(e => e.Metadata.GetOrderedMetadata<IAuthorizeData>().Any(a => a.Policy == OrdersAuthorization.CreatePolicyName))
            .Select(e => Assert.Single(e.Metadata.GetRequiredMetadata<HttpMethodMetadata>().HttpMethods));

        Assert.Equal(["POST"], carriers);
    }
}

/// <summary>Anonymous on purpose: health probes carry no credentials and hold no data; OpenAPI is mapped in Development only.</summary>
internal static class AnonymousAllowList
{
    private static readonly string[] Prefixes = ["/health/", "/openapi/"];

    /// <summary>Routes of endpoints that neither sit on the allow-list nor carry authorization metadata.</summary>
    public static List<string> Unprotected(IServiceProvider services) =>
        services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(e => !Prefixes.Any(p => (e.RoutePattern.RawText ?? "").StartsWith(p, StringComparison.Ordinal)))
            .Where(e => !e.Metadata.GetOrderedMetadata<IAuthorizeData>().Any()
                        || e.Metadata.GetMetadata<IAllowAnonymous>() is not null)
            .Select(e => e.RoutePattern.RawText ?? e.DisplayName ?? "?")
            .ToList();
}
