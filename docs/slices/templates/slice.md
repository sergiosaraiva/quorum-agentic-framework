# VS-nnn: <slice name>

Status: see [`../INDEX.md`](../INDEX.md) (not copied here). Owner: `<role>`.

## Goal

One or two sentences in business terms: who can do what that they could not before.

## Grounding

| Claim | Source (chunk id or record id) |
|-------|--------------------------------|
| `<behaviour>` | `BC-nnn` / `OD-nnn` |

Gaps: list each as a BQ/TQ with its decider. If none, write "none".

## Acceptance criteria

| # | Given / when / then | Test |
|---|---------------------|------|
| 1 | | unit / integration / e2e |

## Scope

In: ... Out: ... Deferred (and why): ...

## Design

The single copy of the design; the readiness analysis links here.

| Layer | Change |
|-------|--------|
| Data | entities, migration |
| API | endpoints, DTOs, auth policy |
| Frontend | components, states |
| Ops | config, alarms |

Simplest option chosen and why each extra layer is needed (or "none").

## Dependencies

Hard: `VS-...`. Soft: `VS-...`.

## Rungs

| Rung | Files | PR |
|------|-------|----|
| R1 | | |

## Carried items

Filled at closure (guide, section 7). "none" if nothing is carried. A carried item is valid only when the same PR adds it to the receiving slice's acceptance criteria with a link back here.

| Item | Class (carried / waived / optional) | Owner (a slice not `Done`, the waiving `OD`, or for an optional item its record id or "none") | Link to the receiving criterion (carried only) |
|------|-------------------------------------|--------------------------------------------------|----------------------------------|

## Approved screen (the spike)

Only when the owner approved a screen spike (`running-screen-spikes`). Behaviour inventory: id, behaviour, status, rung that builds it, and the `OD` id for each row whose status is `different by owner decision`.

## Revision log

| Date | Change |
|------|--------|
