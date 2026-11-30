using Infrastructure.Persistence;
using Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Testcontainers.PostgreSql;

namespace Api.IntegrationTests;

/// <summary>
/// VS-001 R2 (BQ-017, BQ-018, TQ-033): the currency and creator migration against real PostgreSQL. The schema is read from the
/// catalogue and rows are written with raw SQL, so the database itself is what refuses them. Own container per test class.
/// </summary>
public class OrderCurrencyAndCreatorMigrationTests : IAsyncLifetime
{
    private const string StatusMigration = "20261120011427_AlignOrderStatusesToBc001";
    private const string CurrencyMigration = "20261129231611_AddOrderCurrencyAndCreator";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:16-alpine").Build();

    public async ValueTask InitializeAsync() => await _postgres.StartAsync(Ct);

    public async ValueTask DisposeAsync() => await _postgres.DisposeAsync();

    private AppDbContext NewContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(_postgres.GetConnectionString())
            .UseSnakeCaseNamingConvention()
            .Options);

    private async Task MigrateToAsync(string target)
    {
        await using var db = NewContext();
        await db.GetService<IMigrator>().MigrateAsync(target, Ct);
    }

    private async Task<NpgsqlConnection> OpenAsync()
    {
        var connection = new NpgsqlConnection(_postgres.GetConnectionString());
        await connection.OpenAsync(Ct);
        return connection;
    }

    private async Task<object?> ScalarAsync(string sql)
    {
        await using var connection = await OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        return await command.ExecuteScalarAsync(Ct);
    }

    /// <summary>The column set before this migration.</summary>
    private async Task InsertOldAsync(Guid id)
    {
        await using var connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            INSERT INTO "order" (id, customer_name, total_amount, status, created_at, updated_at)
            VALUES (@id, 'Acme Ltd', 10.00, 'draft', now(), now())
            """, connection);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(Ct);
    }

    /// <summary>The column set after this migration; a null argument leaves its column out of the statement.</summary>
    private async Task InsertAsync(string? currency, string? createdBy)
    {
        var columns = (currency is null ? "" : ", currency") + (createdBy is null ? "" : ", created_by");
        var values = (currency is null ? "" : ", @currency") + (createdBy is null ? "" : ", @createdBy");
        await using var connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            $"""
            INSERT INTO "order" (id, customer_name, total_amount, status, created_at, updated_at{columns})
            VALUES (@id, 'Acme Ltd', 10.00, 'draft', now(), now(){values})
            """, connection);
        command.Parameters.AddWithValue("id", Guid.CreateVersion7());
        if (currency is not null)
        {
            command.Parameters.AddWithValue("currency", currency);
        }

        if (createdBy is not null)
        {
            command.Parameters.AddWithValue("createdBy", createdBy);
        }

        await command.ExecuteNonQueryAsync(Ct);
    }

    private async Task<(string Type, int Length, string Nullable, string? Default)?> ColumnAsync(string column)
    {
        await using var connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            SELECT data_type, character_maximum_length, is_nullable, column_default
            FROM information_schema.columns WHERE table_name = 'order' AND column_name = @column
            """, connection);
        command.Parameters.AddWithValue("column", column);
        await using var reader = await command.ExecuteReaderAsync(Ct);
        if (!await reader.ReadAsync(Ct))
        {
            return null;
        }

        return (reader.GetString(0), reader.GetInt32(1), reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetString(3));
    }

    private async Task<long> CurrencyCheckCountAsync() =>
        (long)(await ScalarAsync("SELECT count(*) FROM pg_constraint WHERE conname = 'ck_order_currency'") ?? 0L);

    private async Task<string?> RowAsync(Guid id) =>
        (string?)await ScalarAsync($"""SELECT row_to_json(o)::text FROM "order" o WHERE id = '{id}'""");

    private async Task<List<string>> AppliedAsync()
    {
        await using var db = NewContext();
        return [.. await db.Database.GetAppliedMigrationsAsync(Ct)];
    }

    [Fact]
    public async Task Up_EmptyTable_AddsBothColumnsNotNullWithoutDefaults()
    {
        await MigrateToAsync(StatusMigration);

        await MigrateToAsync(CurrencyMigration);

        Assert.Equal(("character", Order.CurrencyLength, "NO", null), await ColumnAsync("currency"));
        Assert.Equal(("character varying", Order.CreatedByMaxLength, "NO", null), await ColumnAsync("created_by"));
        Assert.Equal(1L, await CurrencyCheckCountAsync());
        Assert.Contains(CurrencyMigration, await AppliedAsync());
    }

    [Fact]
    public async Task Up_AnyOrderRowExists_RefusesCitingTq033AndChangesNothing()
    {
        await MigrateToAsync(StatusMigration);
        var id = Guid.CreateVersion7();
        await InsertOldAsync(id);
        var before = await RowAsync(id);

        var error = await Assert.ThrowsAsync<PostgresException>(() => MigrateToAsync(CurrencyMigration));

        Assert.StartsWith("VS-001: 1 order row(s) exist;", error.MessageText, StringComparison.Ordinal);
        Assert.Contains("TQ-033", error.MessageText, StringComparison.Ordinal);
        Assert.Contains("OD-015", error.MessageText, StringComparison.Ordinal);
        Assert.Equal(before, await RowAsync(id));
        Assert.Null(await ColumnAsync("currency"));
        Assert.Null(await ColumnAsync("created_by"));
        Assert.Equal(0L, await CurrencyCheckCountAsync());
        Assert.DoesNotContain(CurrencyMigration, await AppliedAsync());
    }

    [Fact]
    public async Task Insert_AfterMigration_RefusesAMissingOrWrongShapedCurrencyAndAMissingCreator()
    {
        await MigrateToAsync(CurrencyMigration);

        var noCurrency = await Assert.ThrowsAsync<PostgresException>(() => InsertAsync(null, "user"));
        Assert.Equal((PostgresErrorCodes.NotNullViolation, "currency"), (noCurrency.SqlState, noCurrency.ColumnName));
        var noCreator = await Assert.ThrowsAsync<PostgresException>(() => InsertAsync("EUR", null));
        Assert.Equal((PostgresErrorCodes.NotNullViolation, "created_by"), (noCreator.SqlState, noCreator.ColumnName));

        foreach (var wrong in new[] { "eur", "EU", "E1R", "ÉUR" })
        {
            var error = await Assert.ThrowsAsync<PostgresException>(() => InsertAsync(wrong, "user"));
            Assert.Equal((PostgresErrorCodes.CheckViolation, "ck_order_currency"), (error.SqlState, error.ConstraintName));
        }

        await InsertAsync("EUR", "user");
        Assert.Equal(1L, await ScalarAsync("""SELECT count(*) FROM "order" """));
    }

    [Fact]
    public async Task Down_DropsTheCheckAndBothColumnsAndKeepsTheRows()
    {
        await MigrateToAsync(CurrencyMigration);
        await InsertAsync("EUR", "user");

        await MigrateToAsync(StatusMigration);

        Assert.Null(await ColumnAsync("currency"));
        Assert.Null(await ColumnAsync("created_by"));
        Assert.Equal(0L, await CurrencyCheckCountAsync());
        Assert.Equal(1L, await ScalarAsync("""SELECT count(*) FROM "order" """));
        Assert.DoesNotContain(CurrencyMigration, await AppliedAsync());
    }
}
