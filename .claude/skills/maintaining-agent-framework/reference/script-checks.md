# Script checks

What each framework script catches and what stays a manual check. Command lines and exit codes: `python3 scripts/<name>.py --help`.

## framework_lint.py (every PR, free)

Beyond the checks in the skill body, `python3 scripts/framework_lint.py` runs three repository checks. The map and paths checks run only when the root `CLAUDE.md` sits beside the lint root, so the pre-commit hook (a temp tree) skips them.

| Check | Result | What it finds |
|-------|--------|---------------|
| Agent skills | error | An entry of an agent's `skills:` frontmatter with no `skills/<name>/SKILL.md` |
| Map | error | A `CLAUDE.md` on disk missing from the root `CLAUDE.md` section "Multi-CLAUDE.md Map", or a file listed there that does not exist |
| Paths | warning (error with `--strict`) | A backticked repo-relative path in an agent, skill or `CLAUDE.md` that resolves to nothing. Fenced blocks and single-segment paths are not checked; only paths whose first segment is a top-level repository entry are. Paths that legitimately do not exist yet sit in `PATH_ALLOWLIST` in the script, each with its reason |

## check_preservation.py (local, after a compaction)

`python3 scripts/check_preservation.py [PATH ...] [--changed] [--base-ref REF] [--allow TOKEN ...]`

Run it after shortening a `CLAUDE.md`, agent or skill, normally as `python3 scripts/check_preservation.py --changed --base-ref origin/main`. It reads each checked doc as it was at a git ref. The default ref is `HEAD`, so without `--base-ref` it compares with the last commit and sees only uncommitted work; a committed compaction needs the base ref. Without `--changed` and PATHs it exits 2, and so does a PATH that exists neither at the ref nor on disk. It reports `Nothing dropped` only for the docs it checked: read the count line, and treat 0 docs checked as a setup problem, not a pass. It and reports the rules, ids, paths, headings and thresholds whose last copy in the framework docs is gone. A token moved to another framework doc passes, so moving a rule to its owner is fine. Exit 0: nothing dropped. Exit 1: a token was dropped; restore it, or pass it to `--allow` when the removal is intended (PATHs before `--allow`). Exit 2: usage error. It compares text, so a renamed id or a changed number shows as dropped. It detects only ids, backticked spans, headings, "Immutable Rule N" and numbers with units; a rule stated in prose alone is not detected.

## check_line_cites.py (local and CI)

`python3 scripts/check_line_cites.py` fails when a stored Markdown file cites a line number (`file.ext:N`, `#LN`, "line N" beside a file name). Scope: Markdown under `.claude/`, `docs/`, `kb/`, `questions/`, every `CLAUDE.md` and the root `README.md`, untracked files included. A commit-pinned citation is allowed; there is no baseline and no per-line escape, so rewrite the cite as path plus a stable anchor (`_SHARED-PATTERNS.md`, Citation Format). Optional `--root DIR`. Exit 0 clean, 1 a citation found, 2 bad root.

## Still manual

| Check | How |
|-------|-----|
| Forbidden strings (names, products or hosts of other projects that must not appear in a public template) | `grep -rniE '<pattern list>' .claude docs kb questions README.md CLAUDE.md`, over added and new files; the pattern list is the owner's and stays outside the repository |
| Counts and versions stated in prose | Compare with `ls` and the project files |
| Whether a rule was weakened by a reword | Read the diff; `check_preservation.py` sees dropped tokens, not changed meaning |
