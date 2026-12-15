# Where the next step lives

Detail for `optimizing-task-flow-and-layout` section 3. Choose the lightest pattern that keeps what the step needs in view. The examples use the invented Acme Orders domain. Every pattern still meets the accessibility checks of `evaluating-usability` section 6.

| Pattern | Fits | Does not fit |
|---------|------|--------------|
| Inline edit | A frequent, independent field or cell; rows edited separately; Enter saves, Esc cancels (example: the quantity cell of an order line) | Long forms; cells needing more than a field; wide rows |
| Expandable row | Supporting data of one row, read while scanning the others (example: the line items of an order) | Comparing non-adjacent rows; large content; crowded rows |
| Side column (list-detail) | A summary or one detail that fits a narrow column, read or edited beside a list or form, not opened row after row | A list opened row after row (use the side panel); a detail wider than the column; critical content only in a narrow column |
| Resizable pane | A list-detail where the user sets the split, or help content beside the main | The same cases as the side column; do not add one where a plain side column is enough |
| Inline panel | A panel directly below or beside the trigger, inside the viewport | A panel rendered far from its trigger (for example under the whole table) |
| Side panel (non-modal) | A list opened row after row (TF-3), whatever the detail's size, with the list staying visible; a detail wider than a side column; state that must survive Back and reload | A blocking input or an irreversible confirmation (modal); a one-off summary that fits a side column |
| Modal dialog | Blocking input, an irreversible-action confirmation, a critical warning | A frequent task, a multi-step flow, a large table, a decision that needs the data behind it |
| Full page | A complex or multi-step task, one needing full width or focus, one deeper than the third level, or a view to bookmark and share | A step whose input is on the previous page (TF-2) |
| Tabs | Views never compared with each other | Views the user compares or reads together |

## Side panel behaviour

- Non-modal: the page stays operable; no focus trap. Escape closes it and focus returns to the opener.
- Open state lives in the URL as an id or other non-personal value (one query parameter; never personal data such as a typed name): opening and closing add a history entry, switching rows replaces the entry (TF-10).
- Layout: from a wide window (provisional: 80rem) the panel is a second column beside the list; below that it follows the list at full width.
- Cost: the list loses the panel's width (provisional: 24 to 28rem), so a wide table needs a compact column set while the panel is open.

## Reuse

Use the component the project's frontend pack already provides for a pattern (reuse order: the frontend pack's skill, `frontend-<frontend pack>`, today `frontend-angular`). Do not propose a second overlay component for a need an existing one covers; a need none covers is an owner decision (a TQ), not a new component by default.

Sources for the pattern guidance: [`sources.md`](sources.md), "Context-preserving patterns".
