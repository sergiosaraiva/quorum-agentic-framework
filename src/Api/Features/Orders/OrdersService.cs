using Api.Options;
using Infrastructure.Persistence;
using Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Api.Features.Orders;

public sealed partial class OrdersService(AppDbContext db, IOptions<OrdersOptions> options, TimeProvider clock, ILogger<OrdersService> logger)
{
    /// <summary>
    /// Stores a new order from a normalized and validated request (TQ-027). <paramref name="createdBy"/> is the caller's
    /// subject id from the token, never from the request (BQ-018).
    /// </summary>
    public async Task<OrderResponse> CreateAsync(CreateOrderRequest request, string createdBy, CancellationToken ct)
    {
        // PostgreSQL timestamps hold microseconds, the clock 100 ns ticks: truncate first, so the create response equals
        // what a later read returns.
        var clockNow = clock.GetUtcNow();
        var now = clockNow.AddTicks(-(clockNow.Ticks % TimeSpan.TicksPerMicrosecond));
        var order = new Order
        {
            Id = Guid.CreateVersion7(),
            CustomerName = request.CustomerName,
            TotalAmount = request.TotalAmount,
            Currency = request.Currency,
            // A new order starts as a draft: BC-001 lets the customer edit a draft freely (VS-005, TQ-010).
            Status = OrderStatuses.Draft,
            CreatedAt = now,
            UpdatedAt = now,
            CreatedBy = createdBy,
        };
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        LogOrderCreated(order.Id);
        return ToResponse(order);
    }

    // TQ-031: the order id only; never the customer name (OD-012), the subject id (BQ-018) or a request or entity object.
    [LoggerMessage(Level = LogLevel.Information, Message = "Order {OrderId} created.")]
    private partial void LogOrderCreated(Guid orderId);

    public async Task<OrderResponse?> GetAsync(Guid id, CancellationToken ct) =>
        await db.Orders.AsNoTracking().Where(o => o.Id == id).Select(o => ToResponse(o)).SingleOrDefaultAsync(ct);

    public async Task<PagedResponse<OrderResponse>> ListAsync(int? page, int? pageSize, OrderListFilter filter, CancellationToken ct)
    {
        var (p, size) = NormalizePaging(page, pageSize, options.Value);
        var query = ApplyFilter(db.Orders.AsNoTracking(), filter);
        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(o => o.CreatedAt).ThenBy(o => o.Id)
            .Skip(ComputeSkip(p, size)).Take(size)
            .Select(o => ToResponse(o))
            .ToListAsync(ct);
        return new PagedResponse<OrderResponse>(items, p, size, total);
    }

    internal static (int Page, int PageSize) NormalizePaging(int? page, int? pageSize, OrdersOptions options) =>
        (Math.Max(page ?? 1, 1), Math.Clamp(pageSize ?? options.DefaultPageSize, 1, options.MaxPageSize));

    /// <summary>Row offset computed in long and clamped, so a huge page number cannot overflow int.</summary>
    internal static int ComputeSkip(int page, int pageSize) =>
        (int)Math.Min((long)(page - 1) * pageSize, int.MaxValue);

    /// <summary>PostgreSQL LIKE escape character; a protocol constant, not a tunable.</summary>
    private const string LikeEscapeCharacter = "\\";

    /// <summary>Escapes LIKE wildcards so caller text matches literally; the escape character itself goes first.</summary>
    internal static string EscapeLikePattern(string term) =>
        term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    /// <summary>Applies the filters with AND semantics. Date bounds are UTC days (OD-005); the name is ILIKE on an escaped pattern (OD-003).</summary>
    internal static IQueryable<Order> ApplyFilter(IQueryable<Order> query, OrderListFilter filter)
    {
        if (filter.CreatedFrom is { } from)
        {
            var lower = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            query = query.Where(o => o.CreatedAt >= lower);
        }

        // DateOnly.MaxValue means no upper bound: AddDays(1) would overflow.
        if (filter.CreatedTo is { } to && to != DateOnly.MaxValue)
        {
            var upperExclusive = new DateTimeOffset(to.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            query = query.Where(o => o.CreatedAt < upperExclusive);
        }

        if (filter.CustomerName is { } name)
        {
            var pattern = "%" + EscapeLikePattern(name) + "%";
            query = query.Where(o => EF.Functions.ILike(o.CustomerName, pattern, LikeEscapeCharacter));
        }

        if (filter.Status is { } status)
        {
            query = query.Where(o => o.Status == status);
        }

        return query;
    }

    private static OrderResponse ToResponse(Order o) =>
        new(o.Id, o.CustomerName, o.TotalAmount, o.Currency, o.Status, o.CreatedAt);
}
