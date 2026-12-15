---
name: implementing-vertical-slice-features
description: "Implements a full feature as a vertical slice, end to end: entity, migration, DTOs, service, endpoint, backend tests, frontend API client, component, frontend tests and docs, in the order that prevents broken imports. Use when building a brand-new feature that spans database, API and frontend, or when planning the file sequence of a slice."
---

# Implementing Vertical Slice Features

Design Principles: `.claude/agents/_SHARED-PATTERNS.md`. A slice is the smallest set of files that delivers the stated requirement; each row below is conditional on the feature needing it.

Pack specifics: read `reference/<pack>.md` for the chosen pack (root CLAUDE.md Stack row); today `dotnet` (and `angular`). File paths per row and a worked example live there. Resolve the skill for each role through `routing-to-skills` (role table).

## Quick Reference

Sequence: **Entity -> Migration -> DTOs/validation -> Service -> Endpoint -> Backend tests -> Frontend API client -> Component/state -> Frontend tests -> CLAUDE.md update**

Never reorder: a service cannot be written against a DTO that does not exist yet; a component cannot be written against a client that does not exist yet. Documentation describes what was built, so it is written last.

Before the Entity step: ground behaviour in the KBs (`business-kb`, `qa-kb`), cite chunk and record ids, and record a BQ/TQ question when they are silent or conflict. For a new or redesigned screen, an approved UX definition comes first (`ux-usability-specialist`). Slice ids, dependencies and rung status live in `docs/slices/INDEX.md`; read `docs/slices/CLAUDE.md` before slice work and update the slice status in the same PR.

## When to Use / Not Use

| Use | Do not use |
|-----|------------|
| New feature touching database + API + frontend | Bug fix (touch only the broken layer) |
| 3+ layer skills apply to the planned files | One field added to an existing slice (extend its files) |
| A feature whose slice delivers only some layers (for example backend only): use the rows it needs, see "Partial slices" | A change to existing files that adds no new feature (extend them) |

## The Sequence

| # | Artifact | Skill role | Why this order |
|---|----------|------------|----------------|
| 1 | ORM entity type | `database-<backend pack>` | Nothing downstream can reference a missing type |
| 2 | Entity configuration + migration | `database-<backend pack>`, `writing-migrations-<backend pack>` | Shape follows the entity |
| 3 | Request/response DTOs and validation | `creating-dtos-and-validation-<backend pack>` | The service needs request/response shapes |
| 4 | Application service | `creating-application-services-<backend pack>` | The endpoint delegates to it |
| 5 | Endpoints | `backend-<backend pack>` | Route registration once the service exists |
| 6 | Backend tests: integration, plus unit tests only for logic separable from the database (one or more files named for the behaviour) | `writing-integration-tests-<backend pack>`, `writing-unit-tests-<backend pack>` | Backend proven before the frontend consumes it |
| 7 | Frontend API client and its models | `creating-api-clients-<frontend pack>` | The component needs a typed client |
| 8 | Component(s), plus a shared-state store only if state is shared across unrelated components | `frontend-<frontend pack>`, `managing-state-<frontend pack>` | Built on the existing client |
| 9 | Component tests | `writing-component-tests-<frontend pack>` | Tests the finished component |
| 10 | Root or sub-`CLAUDE.md`, slice status | `updating-internal-docs` | Documents what was built |

Paths per row: `reference/dotnet.md` (rows 1-6, 10), `reference/angular.md` (rows 7-9). Invoke each named skill when you reach its step; the table is a routing pointer, not a substitute for its rules.

## Partial slices

A slice spec (`docs/slices/`) may deliver only some layers. Keep the order and drop the rows the spec does not deliver; do not add a layer to fill the table.

| Slice delivers | Rows to run | Notes |
|----------------|-------------|-------|
| Backend only (for example VS-004 R1) | 1 to 6, 10 | Row 1 and 2 only if the schema changes. The API contract (DTOs, routes, error shape) is the hand-off to a later frontend slice; record it in the slice spec |
| Frontend only | 7 to 10 | The backend contract must already exist; read its DTOs before the client (`verifying-cross-file-coupling`) |

Whole-feature requests from the agents route here either way (`.claude/agents/code-engineer.md`).

## Example

```
Feature: "Team invites" - a user invites a teammate by email.
1. Entity TeamInvite (id, email, status, expiry)
2. Its configuration + migration
3. DTOs: create-invite request, invite response
4. Service (concrete): create, list pending
5. Endpoints: POST and GET on /api/invites, group-level authorization with a named policy
6. Endpoint tests: create 201, invalid email 400, anonymous 401
7. Frontend client + models for invites
8. Invite list and form components (loading, error, empty and data states)
9. Component test for the list
10. Update the feature table in the Api CLAUDE.md and docs/slices/INDEX.md
```

Concrete names and files: `reference/dotnet.md`, `reference/angular.md`.

## Quality Checklist

- [ ] Order respected; every layer the feature needs exists, none it does not
- [ ] Each step used its skill's rules (auth decision, validation, numeric precision, no untyped escape hatches, the frontend's change-detection rule: specifics in `reference/<pack>.md`)
- [ ] Backend DTO shape and frontend type agree (`verifying-cross-file-coupling`)
- [ ] Migration reviewed; tests green; slice status updated

## Common Mistakes

| Wrong | Correct |
|-------|---------|
| Component first against an imagined API | Client from the real DTOs first |
| Whole sequence re-run for a one-field change | Extend existing files |
| Docs written as a plan before code | Docs written last, from what exists |
| Skipping KB grounding for business rules | Cite ids or record a question |

## Related Skills

`routing-to-skills`, the backend, database and frontend skills of the chosen packs (role table in `routing-to-skills`).
