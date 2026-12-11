# Path to skill: angular pack

Paths per the pack's `Paths:` line in `SKILL-INDEX.md` (`frontend/`).

| Path or file | Skill |
|--------------|-------|
| `frontend/src/app/**/*.component.ts`, `*.component.html`, `*.component.css`, `*.component.scss`, and the root `frontend/src/app/app.ts` | `frontend-angular` |
| `frontend/src/app/**/*-api.service.ts`, `**/*.interceptor.ts`, a feature's `models.ts`, response-mapping helpers `**/*-response.ts` | `creating-api-clients-angular` |
| `frontend/src/app/core/*-config.ts` (for example the `API_BASE_URL` token in `api-config.ts`) | `creating-api-clients-angular` |
| `frontend/src/app/app.config.ts` | interceptor registration: `creating-api-clients-angular`; other providers: no single skill, `frontend-angular` for providers |
| Signal store services (class `<Name>Store`; `managing-state-angular` sets no file-name suffix) | `managing-state-angular` |
| `frontend/**/*.spec.ts` | `writing-component-tests-angular` |
| `frontend/e2e/**`, Playwright | `writing-playwright-e2e-tests` (shared) |
