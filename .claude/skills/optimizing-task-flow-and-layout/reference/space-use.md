# Space-use checks

Detail for `optimizing-task-flow-and-layout` section 4. Every number here is a default to calibrate on the adopter's own screens, not a design rule: SP-3 and SP-6 take their figure from the guidance in `sources.md`; the other thresholds and the viewports are starting proposals. For the flow checks, TF-8's 2 to 3 steps comes from the Fluent drawer guidance (applying it to every multi-step panel is ours) and TF-4 uses the widths of one SAP control (provisional elsewhere). A finding that rests on one says "provisional threshold". All findings are Minor at most (SKILL.md section 5).

Viewports (provisional): 1366x768 for "visible without scrolling", 1920x1080 for space use.

| Id | Check | Provisional default |
|----|-------|---------------------|
| SP-1 | A list or table with a related detail, filter or summary shows it beside the list | At content width 1200 px or more; main about two thirds |
| SP-2 | Table width follows content: flag a table that fills most of its container while its content uses little of that width, with nothing beside it | Container fill above 90 percent and content fill below 60 percent |
| SP-3 | A table has 3 or more columns; fewer is a list or a description list | 3 columns |
| SP-4 | A single-line text input is no wider than its maximum length plus a few characters; with no maximum, a standard width; a fixed-length input is sized to its length | Maximum length plus 4, else 40 characters |
| SP-5 | Inside one form group, one column; independent groups or cards sit side by side when width allows. Never interleave one group's fields across columns. The single-column evidence is checkout research (`sources.md`) | Two groups at about 1056 px, three at about 1440 px |
| SP-6 | Prose and help text keep a readable line length | 50 to 75 characters, about 70ch |
| SP-7 | The primary action and the key figures are visible without scrolling | At 1366x768 |
| SP-8 | Sticky chrome (top bar, sticky headers, action bars) together takes a small share of the viewport height | At most 15 percent |
| SP-9 | Content-free area of the first viewport's content region, only on a screen showing data | Under 30 percent at 1920x1080; a review prompt, not a verdict |
| SP-10 | Whitespace groups content: label-to-field gap smaller than field-to-field gap smaller than group-to-group gap, from spacing tokens. Proximity is not waste | None |

Measure with a screenshot per viewport and the rendered element sizes where a browser run is available (`writing-playwright-e2e-tests`); otherwise read the template and styles and report the check as judgement. A thin demo dataset, an empty or prompt state and a short form push SP-9 past its default without a real defect.

Sources and what is only the adopter's own proposal: [`sources.md`](sources.md).
