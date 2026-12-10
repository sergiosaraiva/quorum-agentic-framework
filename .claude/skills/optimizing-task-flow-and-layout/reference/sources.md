# Sources

Published sources behind `optimizing-task-flow-and-layout`. Cite a source only for the fact stated beside it. Each page was opened and compared with the statement beside it on 2026-12-10; pages change, so re-read before quoting a figure in a finding. The SAP file was read in part: the doc comment with the three widths; it is on a moving branch. Figures not listed here are starting proposals, not published facts.

## Interaction cost and task flow

- Interaction cost is the mental and physical effort to reach a goal; remembering information across screens is a cost (https://www.nngroup.com/articles/interaction-cost-definition/).
- NN/g: the "3 clicks" rule is not supported by data in any published study; labels, wayfinding, cost per click and load time are "at least as important" as the number of clicks (https://www.nngroup.com/articles/3-click-rule/).
- Information scent: a label names the destination object and scope (https://www.nngroup.com/articles/information-scent/).
- Recognition over recall: make information and functions visible and easily accessible. "Where it is needed" is our paraphrase (https://www.nngroup.com/articles/recognition-and-recall/).
- Keystroke-level model (Card, Moran and Newell, CACM 23(7), 1980): the operator times in SKILL.md section 1; it models error-free expert time. 0.20 s per key is for an average skilled typist (55 wpm; the range is 0.08 to 1.20 s). The mental-step rule is only the starting rule; later rules remove steps that are fully anticipated, so ours is a simplification (https://en.wikipedia.org/wiki/Keystroke-level_model).
- Pogo-sticking, bouncing between a list and its detail, shows the list lacks deciding information; the page's fix is better item descriptions on the list page. Showing the detail beside the list is our own addition, in line with the primary-detail source (https://www.nngroup.com/articles/pogo-sticking/).

## Context-preserving patterns

- Data tables: modals hide neighbouring records; a non-modal side panel keeps the table usable; expandable rows keep context but hinder comparing non-adjacent rows; inline editing works only if the table is narrow; no hover-only or crowded unlabelled row actions; bulk actions through row checkboxes (https://www.nngroup.com/articles/data-tables/).
- Primary-detail: move through a large list and edit details without losing the place; the selected row is visibly selected; one pane at a time on narrow screens with a way back (https://www.patternfly.org/patterns/primary-detail/design-guidelines).
- Drawers: inline when people need the drawer and the main content at once; multi-step drawers have 2 to 3 steps; never several overlay drawers at once (https://fluent2.microsoft.design/components/web/react/core/drawer/usage).
- Flexible column layout: 3 columns at 1280 px or wider, 2 at 960 to 1280, 1 below 960 (https://raw.githubusercontent.com/SAP/openui5/master/src/sap.f/src/sap/f/FlexibleColumnLayout.js).
- Modal versus non-modal: the page lists uses for a modal, including requesting information critical to continuing, and says non-modal fits when users switch between dialog and page; multi-step flows get a full page. It does not say "only": the stricter TF-5 is our rule (https://www.nngroup.com/articles/modal-nonmodal-dialog/).
- A modal is not for frequent tasks (https://carbondesignsystem.com/components/modal/usage/); one modal at a time, no dialog from a dialog (https://atlassian.design/components/modal-dialog/usage).
- Tabs only when users do not need to see the information under different tabs at once (https://www.nngroup.com/articles/tabs-used-right/). Wizards suit rare unfamiliar processes (https://www.nngroup.com/articles/wizards/).
- Inline edit: return saves and esc cancels; leaving the field also saves (https://atlassian.design/components/inline-edit/usage).
- Data table: an overflow menu with fewer than three options becomes inline icon buttons; a batch action bar appears on selection. Our "labelled" goes beyond this and follows the NN/g data-tables guidance on unlabelled actions (https://carbondesignsystem.com/components/data-table/usage/).
- Context menus: a visible cue and every command reachable another way (https://www.nngroup.com/articles/contextual-menus/).

## Space use and density

- Whitespace groups: a label sits closer to its field than the next field; groups are separated by more space (https://www.nngroup.com/articles/form-design-white-space/).
- Window size classes: the page refers to "a specific canonical layout" for extra space; it does not name list-detail or a supporting pane (https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes).
- Field width should match the expected input length; fixed-length inputs are sized exactly (https://baymard.com/blog/form-field-usability-matching-user-expectations).
- Single-column forms cause fewer errors; its examples of inputs forming one entity are day/month/year, names, city/state/ZIP and card details. This is consumer checkout research; for expert data entry the defensible step is independent field groups side by side, which is our reading (https://baymard.com/blog/avoid-multi-column-forms).
- Line length of prose: 50 to 75 characters is the stated optimum; the page also cites WCAG's 80 or fewer (https://baymard.com/blog/line-length-readability).
- "Tables require three or more columns." Using a list or description list for fewer is our addition (https://carbondesignsystem.com/components/data-table/style/).
- Sticky headers: keep them small, content over chrome (https://www.nngroup.com/articles/sticky-headers/).

## The adopter's own numbers

None is cited here for wasted horizontal space. The SP-1, SP-2, SP-4, SP-5, SP-8 and SP-9 numbers, the 1366x768 and 1920x1080 viewports, the allowance for a confirmation on top of one overlay surface (TF-5) and the use of the drawer step limit for every multi-step panel (TF-8) are starting proposals. The adopter calibrates them on its own screens and records the result.
