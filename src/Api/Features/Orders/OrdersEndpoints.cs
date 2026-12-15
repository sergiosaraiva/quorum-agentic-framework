using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text.Json;
using Api.Options;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Api.Features.Orders;

public static class OrdersEndpoints
{
    public static IEndpointRouteBuilder MapOrdersEndpoints(this IEndpointRouteBuilder app)
    {
        // TQ-029: read once at mapping; an invalid value fails here, so the host does not start.
        var maxCreateRequestBytes = app.ServiceProvider.GetRequiredService<IOptions<OrdersOptions>>().Value.MaxCreateRequestBytes;

        // Explicit auth decision (Immutable Rule 7): the whole group requires the named orders policy.
        // BQ-006 (OD-011): any authenticated caller sees all orders. The policy only requires an
        // authenticated user today; it is the seam where staff/customer roles attach later, without touching the endpoints.
        var group = app.MapGroup("/api/orders").WithTags("Orders").RequireAuthorization(OrdersAuthorization.PolicyName);

        // TQ-025 (SEC-001): order data and filter text (personal data, BQ-010) must not be kept by a browser or proxy cache.
        // The filter sets the header before the handler runs, so it covers 200, 201, 400 and 404 results of this group.
        // Responses produced outside the filter chain (401, 403, 413, 429, 503, a binding failure raised before the filters) carry no order data.
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = CacheControlHeaderValue.NoStoreString;
            return await next(context);
        });

        // The paging and filter values bind as strings and are parsed explicitly, so a malformed value gives
        // validation problem details (TQ-005, OD-016) and a calendar date is exactly yyyy-MM-dd (OD-005).
        // Rate limited per user (TQ-007, OD-018): each call costs two scans.
        group.MapGet("/", async Task<Results<Ok<PagedResponse<OrderResponse>>, ValidationProblem>> (
            string? page, string? pageSize, string? createdFrom, string? createdTo, string? customerName, string? status,
            OrdersService service, IOptions<OrdersOptions> orders, CancellationToken ct) =>
        {
            var (filter, errors) = OrderListFilter.Parse(createdFrom, createdTo, customerName, status);
            var (pageNumber, size) = PagingQuery.Parse(page, pageSize, orders.Value.MaxPageNumber, errors);
            return errors.Count > 0
                ? TypedResults.ValidationProblem(errors)
                : TypedResults.Ok(await service.ListAsync(pageNumber, size, filter, ct));
        }).RequireRateLimiting(OrdersRateLimit.PolicyName);

        group.MapGet("/{id:guid}", async Task<Results<Ok<OrderResponse>, NotFound>> (Guid id, OrdersService service, CancellationToken ct) =>
            await service.GetAsync(id, ct) is { } order ? TypedResults.Ok(order) : TypedResults.NotFound());

        // Create also carries orders-create (BQ-018): a caller without a storable subject id gets 403 from the authorization
        // middleware, before the body is read. It is rate limited per user, counted separately from the list (TQ-028), and
        // its body is capped (TQ-029).
        group.MapPost("/", async Task<Results<Created<OrderResponse>, ValidationProblem>> (
            CreateOrderRequest request, ClaimsPrincipal user, OrdersService service, CancellationToken ct) =>
        {
            // TQ-027: what is validated is what is stored.
            var normalized = request.Normalized();
            var errors = Validate(normalized);
            if (errors.Count > 0)
            {
                return TypedResults.ValidationProblem(errors);
            }

            // The orders-create policy has already refused a caller without a usable id, so the throw is not reachable.
            var createdBy = OrdersAuthorization.CreatorId(user)
                ?? throw new InvalidOperationException($"The {OrdersAuthorization.CreatePolicyName} policy let a caller without a creator id through.");
            var created = await service.CreateAsync(normalized, createdBy, ct);
            return TypedResults.Created($"/api/orders/{created.Id}", created);
        })
        .RequireAuthorization(OrdersAuthorization.CreatePolicyName)
        .RequireRateLimiting(OrdersRateLimit.CreatePolicyName)
        .WithMetadata(new RequestSizeLimitAttribute(maxCreateRequestBytes));

        return app;
    }

    private static Dictionary<string, string[]> Validate(CreateOrderRequest request)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(request, new ValidationContext(request), results, validateAllProperties: true);
        return results
            .SelectMany(r => r.MemberNames.DefaultIfEmpty(""), (r, member) => (member, message: r.ErrorMessage ?? "Invalid"))
            // TQ-008 (OD-019): error keys are camelCase everywhere, matching the JSON property names and the list filters.
            .GroupBy(x => JsonNamingPolicy.CamelCase.ConvertName(x.member))
            .ToDictionary(g => g.Key, g => g.Select(x => x.message).ToArray());
    }
}
