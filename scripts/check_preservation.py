#!/usr/bin/env python3
"""Lossless-compaction check for framework docs. Standard library only; offline.

Shortening a CLAUDE.md, an agent or a skill can drop a rule, an id or a path while the prose still reads fine. This reads each
checked doc as it was at a git ref, extracts its load-bearing tokens and fails when a token is gone from every framework doc of
the working tree. A token that moved to another framework doc passes (moving a rule to its single owner is the point of a
compaction); only dropping the last copy fails.

    python3 scripts/check_preservation.py [PATH ...] [--changed] [--base-ref REF] [--allow TOKEN ...]

    PATH         framework docs to check, relative to the current directory (run from the repo root for repo-relative paths)
    --changed    also check every framework doc that differs between REF and the working tree, deleted ones included
    --base-ref   the git ref whose history holds the "before" text (default HEAD). The text is read at the merge base of REF and
                 HEAD (git merge-base), not at REF's tip, so a branch behind main is not blamed for what main added after the
                 fork; with HEAD nothing changes. The merge base is printed ("Base: <sha> ...") when REF is not HEAD
    --allow      tokens whose removal is intended: reported as allowed, not as dropped. Put every PATH before it; repeat the
                 option or list several tokens. A token that starts with a dash (a removed `--foo`) needs the joined form
                 --allow=--foo, because `--allow --foo` reads --foo as an option and exits 2

Exit 0 nothing dropped, 1 a token was dropped, 2 a usage error (no PATH and no --changed, a path that is not a framework doc or
outside the repository, a PATH that exists neither at the merge base nor on disk, an unknown ref, no merge base between the ref
and HEAD (unrelated histories, or a shallow clone without the fork point), not inside a git repository). When no doc
could be compared (for example --changed with nothing changed since HEAD) it still exits 0 but prints a notice saying so; for
--changed against HEAD the notice suggests --base-ref origin/main, because committed work shows no change against HEAD.

Framework docs: .claude/agents/**/*.md, .claude/skills/**/*.md and every CLAUDE.md (not under node_modules, bin, obj or
.claude/worktrees). The "after" tree is every such file now on disk: tracked ones as edited, and untracked new ones that git
does not ignore, so a section moved into a new file before `git add` still counts. A doc that did not exist at the merge base has nothing to
preserve and is skipped.

Tokens (few on purpose, so a reword is not a failure)
  id       BQ-, TQ-, OD-, VS-, BC-, QF- plus digits
  code     a backticked span of 3+ characters with a letter (path, command, identifier, flag), outside code fences, after a
           `:N` or `:N-M` suffix after a known file extension is removed (a line number is not a fact)
  heading  a Markdown heading's text, outside code fences
  rule     "Immutable Rule N", one token per number: "Immutable Rules 5, 6" is the rules 5 and 6
  number   a percentage, a decimal 0.xx or 1.00, or an integer before a unit word (lines, bytes, KB, chars, characters,
           rounds, minutes, seconds, days, files, rows)
A token is kept when the same token is extracted from some framework doc of the after tree; a code span or a number also counts as
kept when its text still appears in the after tree on word boundaries (a rewrite may drop only the backticks). A heading must
stay a heading. Limits: tokens are compared as text, so a renamed id or a changed number is reported as dropped (use --allow when
that is intended); a number moved to a different unit is a different token.
"""
import sys  # builtin: cannot be shadowed. Nothing else is imported before the next statement (not even `from __future__`, which imports a module)
if __name__ == "__main__" and not sys.flags.isolated and not getattr(sys.flags, "safe_path", False) and sys.path and sys.path[0]:
    del sys.path[0]  # the script directory: a planted scripts/<stdlib-name>.* must not shadow the standard library (OD-032)

import argparse
import os
import re
import subprocess
from pathlib import Path

DOC_PREFIXES = (".claude/agents/", ".claude/skills/")
SKIP_DIRS = {".git", "node_modules", "bin", "obj", ".venv", "venv", "__pycache__"}
SKIP_PREFIXES = (".claude/worktrees/",)

ID_RE = re.compile(r"(?<![\w-])(?:BQ|TQ|OD|VS|BC|QF)-\d+(?![\w-])")
SPAN_RE = re.compile(r"`([^`\n]+)`")
HEADING_RE = re.compile(r"^#{1,6}[ \t]+(.+?)[ \t#]*$", re.M)
RULE_RE = re.compile(r"Immutable Rules? (\d+(?:\s*(?:,|and|&)\s*\d+)*)")  # "Rule 4", "Rules 5, 6", "Rules 5 and 6"
NUMBER_RE = re.compile(
    r"(?<![\w.])(?:\d+(?:\.\d+)?%|[01]\.\d{2}(?!\d)"
    r"|\d[\d,]*\s+(?:lines?|bytes|KB|chars?|characters|rounds?|minutes|seconds|days|files|rows)\b)")
FENCE_RE = re.compile(r"^[ \t]*(```|~~~).*?^[ \t]*\1[ \t]*$", re.M | re.S)
# A pointer is `:N` after a known file extension (the list of scripts/check_line_cites.py), so `127.0.0.1:5432` keeps its port.
FILE_EXTENSIONS = ("py", "cs", "csproj", "slnx", "props", "ts", "tsx", "js", "mjs", "cjs", "jsx", "json", "yml", "yaml", "toml", "md",
                   "sh", "ps1", "sql", "html", "css", "scss", "xml", "txt", "razor", "config")
LINE_POINTER_RE = re.compile(rf"(\.(?:{'|'.join(FILE_EXTENSIONS)})):\d+(?:-\d+)?\b|#L\d+(?:-L?\d+)?\b")
# Plain-text fallback boundaries, so "5 lines" is not found inside "25 lines" nor a path inside a longer one.
FALLBACK_BOUNDS = {"number": (r"(?<![\w.])(?<!\d,)", r"(?!\w)"),  # (?<!\d,): "500 rows" is not inside "1,500 rows"
                    "code": (r"(?<![\w./-])", r"(?![\w/-])(?!\.\w)")}


def norm(text: str) -> str:
    return " ".join(text.split())


def extract(text: str) -> set[tuple[str, str]]:
    """The (kind, token) pairs of one document."""
    text = LINE_POINTER_RE.sub(lambda m: m.group(1) or "", text)
    prose = FENCE_RE.sub("", text)
    found: set[tuple[str, str]] = {("id", m.group(0)) for m in ID_RE.finditer(text)}
    found |= {("rule", f"Immutable Rule {n}") for m in RULE_RE.finditer(text) for n in re.findall(r"\d+", m.group(1))}
    found |= {("number", norm(m.group(0))) for m in NUMBER_RE.finditer(prose)}
    found |= {("heading", norm(m.group(1))) for m in HEADING_RE.finditer(prose)}
    for m in SPAN_RE.finditer(prose):
        span = norm(m.group(1))
        if len(span) >= 3 and re.search(r"[A-Za-z]", span):
            found.add(("code", span))
    return found


def git_env() -> dict[str, str]:
    """The caller's environment without GIT_* (a hook sets GIT_INDEX_FILE and friends: they would redirect every git call)."""
    return {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}


def git(repo: Path, *args: str) -> bytes | None:
    try:
        return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, env=git_env(), check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None


def is_framework_doc(rel: str) -> bool:
    parts = rel.split("/")
    if rel.startswith(SKIP_PREFIXES) or SKIP_DIRS & set(parts[:-1]):
        return False
    return parts[-1] == "CLAUDE.md" or (rel.endswith(".md") and rel.startswith(DOC_PREFIXES))


def after_tree(repo: Path) -> tuple[set[tuple[str, str]], str]:
    """Tokens of every framework doc on disk (tracked and untracked-not-ignored), plus their joined normalised text."""
    out = git(repo, "ls-files", "-co", "--exclude-standard", "-z")
    names = sorted(n for n in (out or b"").decode("utf-8", errors="replace").split("\0") if n)
    tokens: set[tuple[str, str]] = set()
    texts: list[str] = []
    for rel in names:
        if is_framework_doc(rel) and (repo / rel).is_file():
            body = (repo / rel).read_text(encoding="utf-8", errors="replace")
            tokens |= extract(body)
            texts.append(norm(LINE_POINTER_RE.sub(lambda m: m.group(1) or "", body)))
    return tokens, "\n".join(texts)


def kept(kind: str, token: str, tokens: set[tuple[str, str]], text: str) -> bool:
    if (kind, token) in tokens:
        return True
    bounds = FALLBACK_BOUNDS.get(kind)  # ids, rules and headings: exact token only
    return bounds is not None and re.search(bounds[0] + re.escape(token) + bounds[1], text) is not None


def run_check(repo: Path, paths: list[str], ref: str, changed: bool, allow: list[str]) -> dict:
    """{"dropped": [...], "allowed": [...], "checked": [...], "base": <commit>}; raises ValueError on a usage problem.
    The before text is read at the merge base of `ref` and HEAD, so what the ref gained after this branch forked (a branch
    behind main) is not reported as dropped. For the default ref HEAD the merge base is HEAD itself."""
    if git(repo, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}") is None:
        raise ValueError(f"unknown --base-ref {ref!r}: not a commit in this repository")
    merge_base = git(repo, "merge-base", ref, "HEAD")
    if not merge_base or not merge_base.strip():
        raise ValueError(f"no merge base between {ref!r} and HEAD: unrelated histories, or a shallow clone that lacks the "
                         "fork point (fetch more history, for example `git fetch --unshallow`)")
    base = merge_base.decode("utf-8", errors="replace").strip()
    files = list(paths)
    if changed:
        out = git(repo, "diff", "--name-only", "--no-renames", "-z", base, "--")
        if out is None:
            raise ValueError(f"git diff against {base[:12]} (merge base of {ref!r} and HEAD) failed")
        files += [f for f in out.decode("utf-8", errors="replace").split("\0") if f and is_framework_doc(f)]
    for rel in files:
        if not is_framework_doc(rel):
            raise ValueError(f"not a framework doc: {rel}")
    after_tokens, after_text = after_tree(repo)
    dropped: list[dict] = []
    allowed: list[dict] = []
    checked: list[str] = []
    for rel in sorted(set(files)):
        old = git(repo, "show", f"{base}:{rel}")
        if old is None:
            if rel in paths and not (repo / rel).exists():
                raise ValueError(f"{rel} exists neither at {base[:12]} (merge base of {ref!r} and HEAD) nor on disk: check the path")
            continue  # absent at the ref: a new file has nothing to preserve
        checked.append(rel)
        for kind, token in sorted(extract(old.decode("utf-8", errors="replace"))):
            if not kept(kind, token, after_tokens, after_text):
                (allowed if token in allow else dropped).append({"token": token, "kind": kind, "file": rel})
    return {"dropped": dropped, "allowed": allowed, "checked": checked, "base": base}


def report(result: dict, ref: str = "HEAD") -> str:
    lines = [f"Checked {len(result['checked'])} framework doc(s)."]
    if ref != "HEAD":  # the text compared is the merge base's, not the ref's tip: say which commit
        lines.append(f"Base: {result['base'][:12]} (merge base of {ref} and HEAD).")
    if result["allowed"]:
        lines.append(f"Allowed removals ({len(result['allowed'])}):")
        lines += [f"  [{i['kind']}] {i['token']}  (from {i['file']})" for i in result["allowed"]]
    if result["dropped"]:
        lines.append(f"DROPPED, no copy left in any framework doc ({len(result['dropped'])}):")
        lines += [f"  [{i['kind']}] {i['token']}  (from {i['file']})" for i in result["dropped"]]
        lines.append("Restore it, move it to its owner doc, or pass --allow TOKEN if the removal is intended "
                     "(--allow=TOKEN for a token that starts with a dash).")
    else:
        lines.append("Nothing dropped.")
    return "\n".join(lines)


def notice(ref: str, changed: bool, base: str) -> str:
    """Said when no doc was compared: the result is then 'nothing dropped' only because nothing was looked at."""
    where = "HEAD" if ref == "HEAD" else f"{base[:12]}, the merge base of {ref} and HEAD"
    text = f"Notice: nothing was compared (no checked doc exists at {where})."
    if changed and ref == "HEAD":
        text += (" --changed compares the working tree with HEAD, so work that is already committed shows no change;"
                 " use --base-ref origin/main (or the branch point) to check the commits of a branch.")
    return text


def main(argv: list[str] | None = None, cwd: Path | None = None) -> int:
    ap = argparse.ArgumentParser(description="Lossless-compaction check for framework docs.")
    ap.add_argument("paths", nargs="*", help="framework docs to check")
    ap.add_argument("--changed", action="store_true", help="also check every framework doc changed since the ref")
    ap.add_argument("--base-ref", default="HEAD", help="git ref holding the before version (default HEAD)")
    ap.add_argument("--allow", nargs="+", action="extend", default=[], metavar="TOKEN",
                    help="a token whose removal is intended (put PATHs before it)")
    args = ap.parse_args(argv)
    if not args.paths and not args.changed:
        ap.error("give at least one PATH or --changed")
    base = (cwd or Path.cwd()).resolve()
    top = git(base, "rev-parse", "--show-toplevel")
    if top is None:
        print("error: not inside a git repository", file=sys.stderr)
        return 2
    repo = Path(top.decode("utf-8", errors="replace").strip()).resolve()
    rels = []
    for p in args.paths:
        try:
            rels.append((base / p).resolve().relative_to(repo).as_posix())
        except ValueError:
            print(f"error: {p} is outside the repository", file=sys.stderr)
            return 2
    try:
        result = run_check(repo, rels, args.base_ref, args.changed, args.allow)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(report(result, args.base_ref))
    if not result["checked"]:
        print(notice(args.base_ref, args.changed, result["base"]))
    return 1 if result["dropped"] else 0


if __name__ == "__main__":
    sys.exit(main())
