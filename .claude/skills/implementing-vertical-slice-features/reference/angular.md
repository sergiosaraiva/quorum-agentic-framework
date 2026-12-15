# Vertical slice: angular pack specifics

Frontend half of the sequence in `SKILL.md`. Paths belong to the angular pack (`frontend/`); skills are the `-angular` skills named in `.claude/skills/SKILL-INDEX.md`.

## Sequence: frontend rows

| # | File | Skill | Why this order |
|---|------|-------|----------------|
| 7 | `frontend/src/app/features/<feature>/<resource>-api.service.ts` (landed: `orders-api.service.ts`) and `models.ts` | `creating-api-clients-angular` | The component needs a typed client |
| 8 | `frontend/src/app/features/<feature>/` (+ a signal store only if state is shared across unrelated components) | `frontend-angular`, `managing-state-angular` | Built on the existing client |
| 9 | `frontend/**/*.spec.ts` | `writing-component-tests-angular` | Tests the finished component |

## Quality checklist: angular items

- Each step used its skill's rules: no `any`, OnPush.
- DTO shape and TypeScript interface agree (`verifying-cross-file-coupling`).

## Example: Team invites (frontend steps)

```
7. features/invites/invites-api.service.ts + models.ts
8. features/invites/invite-list.ts + invite-form.ts (loading, error, empty and data states)
9. invite-list.spec.ts
```

Steps 1 to 6 and 10 of the same example: `reference/dotnet.md`.

## Related

`frontend-angular`.
