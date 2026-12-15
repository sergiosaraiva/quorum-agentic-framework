# Path to skill: dotnet pack

Paths per the pack's `Paths:` line in `SKILL-INDEX.md` (`src/`, `tests/`).

| Path or file | Skill |
|--------------|-------|
| `src/Api/**/*Endpoints.cs` | `backend-dotnet` |
| `src/Api/**/Dtos.cs`, validators | `creating-dtos-and-validation-dotnet` |
| `src/Api/**/*Service.cs`, DI, typed clients | `creating-application-services-dotnet` |
| Options classes, `appsettings*.json` | `creating-configuration-options` |
| `src/Infrastructure/Persistence/**` | `database-dotnet` |
| `src/Infrastructure/Migrations/**` | `writing-migrations-dotnet` |
| `tests/**` unit tests | `writing-unit-tests-dotnet` |
| `tests/**` integration tests | `writing-integration-tests-dotnet` |
| Mutation tests | `running-mutation-tests-dotnet` |
| CLI tools | `creating-cli-tools-dotnet` |
| Any other file under `src/Api/**` (for example `*Authorization.cs`, `*RateLimit.cs`, `Program.cs`) | `backend-dotnet` |

Rows are checked in order; the first match wins.
