#!/usr/bin/env python3
"""Fail when a stored Markdown file cites a line number. Standard library only.

A line number drifts with every edit of the target, so stored artifacts name the path plus a stable anchor (symbol, heading,
test title, unique quoted literal) instead. Rule: .claude/agents/_SHARED-PATTERNS.md, section "Citation Format (Mandatory)".

    python3 scripts/check_line_cites.py              # scan the repository; exit 1 when any citation is found
    python3 scripts/check_line_cites.py --root DIR   # scan another tree (default: the repository holding this script)

Scope: *.md files under .claude/, docs/, kb/ and questions/, every CLAUDE.md and the root README.md; tracked files and untracked
ones that git does not ignore (so it works before a commit); without a git checkout, every such file on disk except
node_modules, bin, obj, venv and .claude/worktrees. Exit 0 clean, 1 a citation found, 2 the root is not a directory.

A line citation, per line (fenced code blocks are scanned too):
  file:N      a file name with a known extension, then a colon and a number, a range (`:10-20`), a list (`:10,12`) or an L
              prefix (`:L10`); closing backticks, `**` or `)` may sit before the colon (`a.cs`:10, **a.cs**:10, [a.cs](a.cs):10)
  #LN         a URL or anchor fragment `#L10` or `#L10-L20` (upper-case L; a heading anchor is lower-case)
  line N      prose `line 7`, `lines 7-9`, `lines 7 to 9`, `lines 7 and 9` on a line that also names a file (a known extension,
              or Dockerfile / Makefile). A decimal after the number (`line 1.5`) is not a line number
Allowed (never reported)
  - the commit-pinned form `path@<7-40 hex>:N` (a commit never changes); a GitHub permalink `/blob|blame|raw/<40 hex>/...#LN`.
    A prose `line N` on a line that holds such a pinned cite is allowed too (it refers to the pinned file)
  - host:port, times, `path:line` and any `file:` not followed by a digit; a file with an unknown extension
Limits: a port after a file-like name (`appsettings.json:8080`) is reported as a line number, like any `name.ext:N`; there is no
exception, so write the host (`localhost:8080`) or the setting's name instead. A line number written another way (`row 12`, `L12`
alone, `p.12`), a continuation after the first cite (`a.cs:1, :5`, which the first hit already flags) and an extension outside
EXTENSIONS are not seen; `line N` on a line that names no file is not flagged (the sentence is usually about something else). There
is no baseline and no per-line escape: rewrite the cite as path + anchor, or pin it to a commit.
"""
import sys  # builtin: cannot be shadowed. Nothing else is imported before the next statement (not even `from __future__`, which imports a module)
if __name__ == "__main__" and not sys.flags.isolated and not getattr(sys.flags, "safe_path", False) and sys.path and sys.path[0]:
    del sys.path[0]  # the script directory: a planted scripts/<stdlib-name>.* must not shadow the standard library (OD-032)

import argparse
import os
import re
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCOPE_PREFIXES = (".claude/", "docs/", "kb/", "questions/")
SKIP_DIRS = {".git", "node_modules", "bin", "obj", ".venv", "venv", "__pycache__"}
SKIP_PREFIXES = (".claude/worktrees/",)
EXTENSIONS = ("py", "cs", "csproj", "slnx", "props", "ts", "tsx", "js", "mjs", "cjs", "jsx", "json", "yml", "yaml", "toml", "md",
              "sh", "ps1", "sql", "html", "css", "scss", "xml", "txt", "razor", "config")
FILE = rf"(?:[\w.\-/\\]*\w\.(?:{'|'.join(EXTENSIONS)})|\b(?:Dockerfile|Makefile)\b)"
NUMBER = r"\d+(?!\d|\.\d)"
LINESPEC = rf"L?{NUMBER}(?:[-\u2013,]L?{NUMBER})*"  # 12, L12, 10-20, L10-L20, 10,12
# file[@ref]:spec. A ref of 7-40 hex characters is a commit, which never changes; a branch or tag is not pinned.
FILE_LINE = re.compile(rf"(?<![\w@])(?P<file>{FILE})(?:@(?P<ref>[\w.\-/]+))?(?:`|\*\*|\))*:{LINESPEC}")  # a closing backtick, bold or link paren may sit before the colon
COMMIT = re.compile(r"[0-9a-f]{7,40}")
FRAGMENT = re.compile(rf"#L{NUMBER}(?:[-\u2013]L?{NUMBER})?")
PERMALINK = re.compile(r"/(?:blob|blame|raw)/[0-9a-f]{40}/")
PROSE_LINE = re.compile(rf"\blines?\s+{NUMBER}(?:\s*(?:-|–|to|and)\s*{NUMBER})?", re.I)
FILE_TOKEN = re.compile(rf"(?<![\w@]){FILE}(?![\w@])")


def in_scope(rel: str) -> bool:
    parts = rel.split("/")
    if not rel.endswith(".md") or rel.startswith(SKIP_PREFIXES) or SKIP_DIRS & set(parts[:-1]):
        return False
    return rel.startswith(SCOPE_PREFIXES) or parts[-1] == "CLAUDE.md" or rel == "README.md"


def repo_files(repo: Path) -> list[str]:
    """Repo-relative POSIX paths of existing files: tracked plus untracked-not-ignored in a git checkout (the caller's GIT_*
    variables are not passed on), else a walk. The same listing as scripts/framework_lint.py repo_files."""
    if (repo / ".git").exists():
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        try:
            proc = subprocess.run(["git", "-C", str(repo), "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, env=env)
        except OSError:  # no git binary on PATH: walk the tree instead
            proc = None
        if proc is not None and proc.returncode == 0:
            names = (n for n in proc.stdout.decode("utf-8", errors="replace").split("\0") if n)
            return sorted(n for n in names if (repo / n).is_file())
    found = []
    for base, dirs, files in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        found += [(Path(base) / f).relative_to(repo).as_posix() for f in files]
    return sorted(found)


def citations(line: str) -> list[str]:
    """The line citations in one line of text (see the module docstring)."""
    hits, pinned = [], False
    for m in FILE_LINE.finditer(line):
        if m.group("ref") and COMMIT.fullmatch(m.group("ref")):
            pinned = True
        else:
            hits.append(m.group(0))
    for m in FRAGMENT.finditer(line):
        start = max(line.rfind(c, 0, m.start()) for c in " \t(<[\"'") + 1  # the URL or path token before the fragment
        if not PERMALINK.search(line[start:m.start()]):
            hits.append(m.group(0))
    if not pinned and not PERMALINK.search(line) and FILE_TOKEN.search(line):
        hits += [m.group(0) for m in PROSE_LINE.finditer(line)]
    return hits


def scan(repo: Path) -> list[str]:
    """`path:line: citation` for every hit under the scope."""
    found = []
    for rel in repo_files(repo):
        if in_scope(rel):
            for n, line in enumerate((repo / rel).read_text(encoding="utf-8", errors="replace").splitlines(), 1):
                found += [f"{rel}:{n}: cites a line number: {hit!r}" for hit in citations(line)]
    return found


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(REPO_ROOT), help="tree to scan (default: the repository holding this script)")
    root = Path(ap.parse_args(argv).root).resolve()
    if not root.is_dir():
        print(f"error: {root} is not a directory", file=sys.stderr)
        return 2
    hits = scan(root)
    for hit in hits:
        print(hit)
    print(f"line citations: {len(hits)} found; name the path plus a stable anchor instead "
          f"(.claude/agents/_SHARED-PATTERNS.md, Citation Format)" if hits else "line citations: none")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
