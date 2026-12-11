# Deployment: dotnet pack specifics

.NET image and migration details for `SKILL.md`.

## Pipeline sketch values

- Build step: `file: src/Api/Dockerfile` in the `docker/build-push-action` step.
- Migrate step: `./scripts/migrate.sh` applies the `efbundle` (EF Core migration bundle) and fails the run on first error. The script lives in the repo, or the job downloads the migration bundle artifact.

## Base image selection

Choose the smallest viable variant from registry-verified tags and measured size, never from memory. For the shipped runtime stage, viable means no shell, no package manager, non-root.

| Role | Image | Notes |
|------|-------|-------|
| .NET runtime (default) | `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled` | Shell-less, non-root; verify the tag and size |
| .NET runtime needing ICU/time zones | `...:10.0-noble-chiseled-extra` | Adds ICU and tzdata, still shell-less |
| Build stage | `mcr.microsoft.com/dotnet/sdk:10.0` | Never shipped |

A deviation needs an adjacent comment with a reason and a source. Image scanning and registry policy are a separate decision; flag if none exists. Publish multi-arch only if the target mixes architectures; build on the architecture you run.

## Related

`writing-migrations-dotnet` (the migrations the `efbundle` applies).
