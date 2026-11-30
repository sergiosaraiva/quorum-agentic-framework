using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Infrastructure.Migrations
{
    /// <summary>
    /// VS-001 R2 (BQ-017, BQ-018): adds <c>currency</c> and <c>created_by</c> to <c>order</c>, both NOT NULL with no default.
    /// No value exists for a row written before the change (OD-015: no global currency; an old row's creator is unknown),
    /// so the migration refuses to run while the table has any row (TQ-033). Npgsql runs it in one transaction, so a refusal
    /// changes nothing and records nothing; a row inserted after the check still fails the ADD COLUMN.
    /// Down is lossy: the currency and the creator of every row are lost.
    /// </summary>
    public partial class AddOrderCurrencyAndCreator : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // First, so a refusal names the cause and the records instead of a bare NOT NULL violation.
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF EXISTS (SELECT 1 FROM "order") THEN
                        RAISE EXCEPTION 'VS-001: % order row(s) exist; currency and created_by have no value to give them (TQ-033, OD-015). Migrate an empty order table.',
                            (SELECT count(*) FROM "order");
                    END IF;
                END
                $$;
                """);

            migrationBuilder.AddColumn<string>(
                name: "created_by",
                table: "order",
                type: "character varying(255)",
                maxLength: 255,
                nullable: false);

            migrationBuilder.AddColumn<string>(
                name: "currency",
                table: "order",
                type: "character(3)",
                fixedLength: true,
                maxLength: 3,
                nullable: false);

            migrationBuilder.AddCheckConstraint(
                name: "ck_order_currency",
                table: "order",
                sql: "currency ~ '^[A-Z]{3}$'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_order_currency",
                table: "order");

            migrationBuilder.DropColumn(
                name: "created_by",
                table: "order");

            migrationBuilder.DropColumn(
                name: "currency",
                table: "order");
        }
    }
}
