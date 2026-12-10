# Sources

Published sources behind `optimizing-task-flow-and-layout`. Cite a source only for the fact stated beside it. Pages were read for the original research; re-read before quoting a figure in a finding. Figures not listed here are provisional defaults, not published facts.

## Interaction cost and task flow

- Interaction cost is the mental and physical effort to reach a goal; remembering information across screens is a cost (https://www.nngroup.com/articles/interaction-cost-definition/).
- The "3 clicks" rule has no data behind it; cost per click, labels, wayfinding and load time matter more (https://www.nngroup.com/articles/3-click-rule/).
- Information scent: a label names the destination object and scope (https://www.nngroup.com/articles/information-scent/).
- Recognition over recall: show needed information where it is needed (https://www.nngroup.com/articles/recognition-and-recall/).
- Keystroke-level model (Card, Moran and Newell, CACM 23(7), 1980): the operator times in SKILL.md section 1; it models error-free expert time (https://en.wikipedia.org/wiki/Keystroke-level_model).
- Pogo-sticking, bouncing between a list and its detail, shows the list lacks deciding information: improve the list or show the detail beside it (https://www.nngroup.com/articles/pogo-sticking/).

## Context-preserving patterns

- Data tables: modals hide neighbouring records; a non-modal side panel keeps the table usable; expandable rows keep context but hinder comparing non-adjacent rows; inline editing works only if the table is narrow; no hover-only or crowded unlabelled row actions; bulk actions through row checkboxes (https://www.nngroup.com/articles/data-tables/).
- Primary-detail: move through a large list and edit details without losing the place; the selected row is visibly selected; one pane at a time on narrow screens with a way back (https://www.patternfly.org/patterns/primary-detail/design-guidelines).
- Drawers: inline when people need the drawer and the main content at once; multi-step drawers have 2 to 3 steps; never several overlay drawers at once (https://fluent2.microsoft.design/components/web/react/core/drawer/usage).
- Flexible column layout: 3 columns at 1280 px or wider, 2 at 960 to 1280, 1 below 960 (https://raw.githubusercontent.com/SAP/openui5/master/src/sap.f/src/sap/f/FlexibleColumnLayout.js).
- Modal versus non-modal: modal only for critical warnings, blocking input or splitting a complex task; non-modal when users switch between dialog and page; multi-step flows get a full page (https://www.nngroup.com/articles/modal-nonmodal-dialog/).
- A modal is not for frequent tasks (https://carbondesignsystem.com/components/modal/usage/); one modal at a time, no dialog from a dialog (https://atlassian.design/components/modal-dialog/usage).
- Tabs only when users do not need to see the information under different tabs at once (https://www.nngroup.com/articles/tabs-used-right/). Wizards suit rare unfamiliar processes (https://www.nngroup.com/articles/wizards/).
- Inline edit: Enter saves, Esc cancels (https://atlassian.design/components/inline-edit/usage).
- Data table: fewer than 3 row actions inline, else a visible overflow menu; a batch action bar appears on selection (https://carbondesignsystem.com/components/data-table/usage/).
- Context menus: a visible cue and every command reachable another way (https://www.nngroup.com/articles/contextual-menus/).

## Space use and density

- Whitespace groups: a label sits closer to its field than the next field; groups are separated by more space (https://www.nngroup.com/articles/form-design-white-space/).
- Window size classes: use list-detail or a supporting pane to use extra space (https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes).
- Field width should match the expected input length; fixed-length inputs are sized exactly (https://baymard.com/blog/form-field-usability-matching-user-expectations).
- Single-column forms cause fewer errors; the exception is 2 to 3 inputs forming one entity on a line, such as from and to dates. This is consumer checkout research; for expert data entry the defensible step is independent field groups side by side (https://baymard.com/blog/avoid-multi-column-forms).
- Line length of prose: 50 to 75 characters (https://baymard.com/blog/line-length-readability).
- A table has 3 or more columns; fewer is a list or description list (https://carbondesignsystem.com/components/data-table/style/).
- Sticky headers: keep them small, content over chrome (https://www.nngroup.com/articles/sticky-headers/).

## The adopter's own numbers

No published, validated threshold for wasted horizontal space exists. The SP-1, SP-2, SP-4, SP-5, SP-8 and SP-9 numbers, the 1366x768 and 1920x1080 viewports, the allowance for a confirmation on top of one overlay surface (TF-5) and the use of the drawer step limit for every multi-step panel (TF-8) are starting proposals. The adopter calibrates them on its own screens and records the result.
