# Vertical slice: dotnet pack specifics

Backend half of the sequence in `SKILL.md`. Paths and files below belong to the dotnet pack (`src/`, `tests/`); skills are the `-dotnet` skills named in `.claude/skills/SKILL-INDEX.md`.

## Sequence: backend rows

| # | File | Skill | Why this order |
|---|------|-------|----------------|
| 1 | `src/Infrastructure/Persistence/Entities/<Schema>/<Entity>.cs` | `database-dotnet` | Nothing downstream can reference a missing type |
| 2 | `.../Configurations/<Schema>/<Entity>Configuration.cs` + migration | `database-dotnet`, `writing-migrations-dotnet` | Shape follows the entity |
| 3 | `src/Api/Features/<Feature>/Dtos.cs` | `creating-dtos-and-validation-dotnet` | The service needs request/response shapes |
| 4 | `src/Api/Features/<Feature>/<Feature>Service.cs` | `creating-application-services-dotnet` | The endpoint delegates to it |
| 5 | `src/Api/Features/<Feature>/<Feature>Endpoints.cs` | `backend-dotnet` | Route registration once the service exists |
| 6 | `tests/Api.IntegrationTests/<Feature>Endpoints*Tests.cs` (one or more files named for the behaviour, for example `OrdersEndpointsTests.cs`, `OrdersSearchTests.cs`; + unit tests only for logic separable from the database) | `writing-integration-tests-dotnet`, `writing-unit-tests-dotnet` | Backend proven before the frontend consumes it |
| 10 | Root or sub-`CLAUDE.md` (for example the Api `CLAUDE.md` feature table), slice status | `updating-internal-docs` | Documents what was built |

## Quality checklist: dotnet items

- Each step used its skill's rules: auth decision, validation, `HasPrecision`.
- Migration reviewed (`writing-migrations-dotnet`).

## Example: Team invites (backend steps)

```
Feature: "Team invites" - a user invites a teammate by email.
1. TeamInvite.cs (Id, Email, Status, ExpiresAt)
2. TeamInviteConfiguration.cs + migration AddTeamInvite
3. Dtos.cs: CreateInviteRequest(Email), InviteDto(Id, Email, Status, ExpiresAt)
4. TeamInviteService (concrete): CreateAsync, ListPendingAsync
5. TeamInviteEndpoints: POST / and GET / in MapGroup("/api/invites").RequireAuthorization(<named policy>) (group-level, as `backend-dotnet`)
6. TeamInviteEndpointTests: create 201, invalid email 400, anonymous 401
10. Update the Api CLAUDE.md feature table and docs/slices/INDEX.md
```

Steps 7 to 9 of the same example: `reference/angular.md`.

## Related

`backend-dotnet`, `database-dotnet`, `writing-integration-tests-dotnet`.
