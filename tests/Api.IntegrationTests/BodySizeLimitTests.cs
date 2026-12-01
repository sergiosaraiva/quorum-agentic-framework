using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Api.Common;
using Api.Features.Orders;
using Api.Options;
using Infrastructure.Persistence;
using Infrastructure.Persistence.Entities;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Api.IntegrationTests;

/// <summary>The real host behind Kestrel: only a real server enforces the size limit while it reads a body.</summary>
public sealed class KestrelApiFactory : ApiFactory
{
    public KestrelApiFactory() => UseKestrel(0); // any free port
}

/// <summary>VS-001 criteria 44 and 45 (TQ-029): the body cap of create, <c>Orders:MaxCreateRequestBytes</c>.</summary>
public class BodySizeLimitTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static int Cap(ApiFactory host) => host.Services.GetRequiredService<IOptions<OrdersOptions>>().Value.MaxCreateRequestBytes;

    /// <summary>A body whose values are valid, padded with whitespace to <paramref name="bytes"/> bytes (ASCII).</summary>
    private static string PaddedBody(string customerName, int bytes)
    {
        var body = $"{{\"customerName\":\"{customerName}\",\"totalAmount\":10,\"currency\":\"EUR\"";
        return body + new string(' ', bytes - body.Length - 1) + "}";
    }

    private static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");

    private static async Task<int> CountByNameAsync(ApiFactory host, string customerName)
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Orders.CountAsync(o => o.CustomerName == customerName, Ct);
    }

    private static async Task AssertTooLargeProblemAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(413, doc.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(RequestBodyLimit.Title, doc.RootElement.GetProperty("title").GetString());
        Assert.Equal(RequestBodyLimit.Type, doc.RootElement.GetProperty("type").GetString());
        Assert.False(string.IsNullOrEmpty(doc.RootElement.GetProperty("traceId").GetString()));
    }

    private static HttpRequestMessage Chunked(string body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/orders") { Content = Json(body) };
        request.Headers.TransferEncodingChunked = true; // no Content-Length is sent
        return request;
    }

    [Fact]
    public async Task Create_DeclaredLengthOverTheCap_Returns413ProblemDetailsAndStoresNothing()
    {
        var name = $"big-{Guid.NewGuid():N}";

        var response = await factory.CreateClient().PostAsync("/api/orders", Json(PaddedBody(name, Cap(factory) + 1)), Ct);

        await AssertTooLargeProblemAsync(response);
        Assert.Equal(0, await CountByNameAsync(factory, name));
    }

    [Fact]
    public async Task Create_DeclaredLengthAtTheCap_IsAccepted()
    {
        var name = $"fit-{Guid.NewGuid():N}";

        var response = await factory.CreateClient().PostAsync("/api/orders", Json(PaddedBody(name, Cap(factory))), Ct);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    // POST precedence (VS-001 Design): authorization answers before the cap.
    [Theory]
    [InlineData(ApiFactory.AnonymousHeader, "1", HttpStatusCode.Unauthorized)]
    [InlineData(ApiFactory.SubjectClaimHeader, ApiFactory.NoSubjectClaim, HttpStatusCode.Forbidden)]
    public async Task Create_OversizeBodyFromARefusedCaller_IsRefusedBeforeTheCap(string header, string value, HttpStatusCode expected)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(header, value);

        var response = await client.PostAsync("/api/orders", Json(PaddedBody("refused", Cap(factory) + 1)), Ct);

        Assert.Equal(expected, response.StatusCode);
    }

    // TQ-029: the limit is the option, not a constant. Every other test here runs at the default, so only a host with another
    // value shows that the cap is read from Orders:MaxCreateRequestBytes (2048 is the smallest value the option accepts).
    private const int ConfiguredCap = 2048;

    private WebApplicationFactory<Program> WithConfiguredCap() => factory.WithWebHostBuilder(builder =>
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
            new Dictionary<string, string?> { ["Orders:MaxCreateRequestBytes"] = ConfiguredCap.ToString(System.Globalization.CultureInfo.InvariantCulture) })));

    [Theory]
    [InlineData(ConfiguredCap + 1)]
    [InlineData(4096)] // above the configured cap, below the default one
    public async Task Create_DeclaredLengthOverAConfiguredCap_Returns413ProblemDetailsAndStoresNothing(int bytes)
    {
        await using var host = WithConfiguredCap();
        var name = $"configured-{Guid.NewGuid():N}";

        var response = await host.CreateClient().PostAsync("/api/orders", Json(PaddedBody(name, bytes)), Ct);

        Assert.Equal(ConfiguredCap, host.Services.GetRequiredService<IOptions<OrdersOptions>>().Value.MaxCreateRequestBytes);
        await AssertTooLargeProblemAsync(response);
        Assert.Equal(0, await CountByNameAsync(factory, name));
    }

    [Fact]
    public async Task Create_DeclaredLengthAtAConfiguredCap_IsAccepted()
    {
        await using var host = WithConfiguredCap();

        var response = await host.CreateClient().PostAsync("/api/orders", Json(PaddedBody($"configured-fit-{Guid.NewGuid():N}", ConfiguredCap)), Ct);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    // A caller whose Accept excludes JSON still gets the 413, bare: the problem writer finds no match and must not throw (a 500).
    // The same rule is tested for the 429 in RateLimitAndTimeoutTests.
    [Fact]
    public async Task Create_DeclaredLengthOverTheCap_WithAnAcceptThatExcludesJson_Returns413NotServerError()
    {
        var name = $"accept-{Guid.NewGuid():N}";
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Accept.ParseAdd("text/plain");

        var response = await client.PostAsync("/api/orders", Json(PaddedBody(name, Cap(factory) + 1)), Ct);

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0, await CountByNameAsync(factory, name));
    }

    // Criterion 45 (BQ-028): the largest name, every character written as a six-byte \u escape.
    [Fact]
    public async Task Create_UnpaddedBodyWithAFullyEscapedNameOfMaximumLength_IsAcceptedUnderTheDefaultCap()
    {
        var escaped = string.Concat(Enumerable.Repeat("\\u00e9", Order.CustomerNameMaxLength));
        var body = $"{{\"customerName\":\"{escaped}\",\"totalAmount\":1000000000.00,\"currency\":\"EUR\"}}";

        var response = await factory.CreateClient().PostAsync("/api/orders", Json(body), Ct);

        Assert.Equal(new OrdersOptions().MaxCreateRequestBytes, Cap(factory));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<OrderResponse>(Ct);
        Assert.Equal(new string('é', Order.CustomerNameMaxLength), created?.CustomerName);
    }

    // Probes P-4 and P-8: behind Kestrel a chunked body over the cap is stopped while it is read. Outside Development the
    // framework answers a bare 413, which TQ-029 accepts for a body with no declared length.
    [Fact]
    public async Task Create_ChunkedBodyOverTheCap_UnderKestrel_Returns413AndStoresNothing()
    {
        await using var host = new KestrelApiFactory();
        await host.InitializeAsync();
        var client = host.CreateClient();
        var name = $"chunked-{Guid.NewGuid():N}";
        var control = $"chunked-fit-{Guid.NewGuid():N}";

        using var tooLarge = Chunked(PaddedBody(name, Cap(host) + 1));
        var response = await client.SendAsync(tooLarge, Ct);
        // Kestrel counts the chunk framing toward the limit, so the control stays clearly below the cap.
        using var fits = Chunked(PaddedBody(control, Cap(host) / 2));
        var accepted = await client.SendAsync(fits, Ct);

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(0, await CountByNameAsync(host, name));
        // Control: a chunked request within the cap is read and stored, so the 413 is the size limit.
        Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
    }

    /// <summary>A body that declares no length: <see cref="HttpContent"/> sends no <c>Content-Length</c> when it cannot compute one.</summary>
    private sealed class UnknownLengthContent : HttpContent
    {
        private readonly byte[] _bytes;

        public UnknownLengthContent(string body)
        {
            _bytes = Encoding.UTF8.GetBytes(body);
            Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
        }

        protected override Task SerializeToStreamAsync(Stream stream, System.Net.TransportContext? context) =>
            stream.WriteAsync(_bytes, 0, _bytes.Length);

        protected override bool TryComputeLength(out long length)
        {
            length = 0;
            return false;
        }
    }

    // Probe P-4, the TestServer half. The in-process server cannot apply the framework part of the cap (the framework logs "This
    // server does not support the IHttpMaxRequestBodySizeFeature"), and its client handler buffers the content and sets a
    // Content-Length even for content that computes none, so a chunked body cannot be sent in process. An oversize body is
    // therefore answered by the declared-length middleware: a 413 with a problem body, where the framework's own 413 is bare.
    // The chunked case is tested above, under Kestrel.
    [Fact]
    public async Task Create_ContentWithNoComputedLength_UnderTestServer_IsAnsweredByTheDeclaredLengthCheckNotTheFramework()
    {
        var name = $"testserver-{Guid.NewGuid():N}";
        using var content = new UnknownLengthContent(PaddedBody(name, Cap(factory) + 1));

        var response = await factory.CreateClient().PostAsync("/api/orders", content, Ct);

        await AssertTooLargeProblemAsync(response);
        Assert.Equal(0, await CountByNameAsync(factory, name));
    }

    [Fact]
    public async Task Create_DeclaredLengthOverTheCap_UnderKestrel_Returns413ProblemDetailsAndStoresNothing()
    {
        await using var host = new KestrelApiFactory();
        await host.InitializeAsync();
        var name = $"declared-{Guid.NewGuid():N}";

        var response = await host.CreateClient().PostAsync("/api/orders", Json(PaddedBody(name, Cap(host) + 1)), Ct);

        await AssertTooLargeProblemAsync(response);
        Assert.Equal(0, await CountByNameAsync(host, name));
    }
}
