# Path to skill: angular pack

Paths per the pack's `Paths:` line in `SKILL-INDEX.md` (`frontend/`).

| Path or file | Skill |
|--------------|-------|
| `frontend/src/app/**/*-api.service.ts`, `**/*.interceptor.ts`, a feature's `models.ts` | `creating-api-clients-angular` |
| `frontend/src/app/core/*-config.ts` (for example the `API_BASE_URL` token in `api-config.ts`) | `creating-api-clients-angular` |
| `frontend/src/app/app.config.ts` | HTTP, interceptor, `API_BASE_URL` and `AUTH_TOKEN` providers: `creating-api-clients-angular`; a root-level store provider: `managing-state-angular`; anything else: `frontend/CLAUDE.md` |
| Signal store services (class `<Name>Store`; `managing-state-angular` sets no file-name suffix) | `managing-state-angular` |
| `frontend/**/*.spec.ts` | `writing-component-tests-angular` |
| `frontend/e2e/**`, Playwright | `writing-playwright-e2e-tests` (shared) |
| Any other file under `frontend/src/app/**`: components and pages with or without a `.component` suffix (`app.ts`, `*.component.ts` with its `.html`, `.css`, `.scss`), pipes, directives, `shared/`, and helpers such as `*-response.ts` (error and empty states; `frontend/CLAUDE.md`, "Errors and telemetry") | `frontend-angular` |

Rows are checked in order; the first match wins.
