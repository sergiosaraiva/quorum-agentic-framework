"""Tests for scripts/check_line_cites.py. Run: python3 -m unittest discover -s scripts/tests"""
import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import check_line_cites as cl  # noqa: E402

def setUpModule():
    """The temporary repositories must not depend on the developer's git configuration (signing, hooks path, init branch)."""
    patcher = mock.patch.dict(os.environ, {"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull})
    patcher.start()
    unittest.addModuleCleanup(patcher.stop)


SHA40 = "a" * 40
ISOLATED_GIT = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}  # the developer's global config (gpgsign, hooks, excludes) must not apply


def write(root: Path, files: dict[str, str]) -> None:
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text, encoding="utf-8")


class CitationTests(unittest.TestCase):
    def test_every_forbidden_form_is_found(self):
        for line in (
            "See src/Api/Program.cs:42 for the host.",
            "See `Program.cs`:42 for the host.",
            "Range src/a.ts:10-20 and list a.ts:10,12 and prefix a.ts:L10.",
            "See docs/x.md:7.",
            "Dockerfile:3 sets the user.",
            "[link](docs/x.md#L12) and https://example.com/x.cs#L10-L20",
            "https://github.com/o/r/blob/main/x.cs#L10",
            "a.cs@main:12 names a branch, which moves",
            "a.cs@abc12:12 is too short to be a commit",
            "The check lives in Program.cs, line 42.",
            "Program.cs lines 10-20 hold it; also lines 3 to 5 and lines 3 and 5 of x.py.",
            "In `Dockerfile`, Line 3 sets it.",
            "Bold **Program.cs**:42 and link [Program.cs](src/Program.cs):42 and both **`a.cs`**:7.",
            "Set `appsettings.json:8080`, a port after a file-like name, is reported (documented limit).",
        ):
            with self.subTest(line=line):
                self.assertTrue(cl.citations(line), line)

    def test_closing_backtick_bold_and_link_paren_before_the_colon_are_seen(self):
        for line, hit in (("**a.cs**:10", "a.cs**:10"), ("[a.cs](a.cs):10", "a.cs):10"), ("`a.cs`:10", "a.cs`:10"),
                          ("**`a.cs`**:10-12", "a.cs`**:10-12")):
            with self.subTest(line=line):
                self.assertEqual(cl.citations(line), [hit])

    def test_each_form_reports_the_cite_text(self):
        self.assertEqual(cl.citations("see src/a.cs:12-20 here"), ["src/a.cs:12-20"])
        self.assertEqual(cl.citations("a.md#L5-L9"), ["#L5-L9"])
        self.assertEqual(cl.citations("x.py lines 5 to 9"), ["lines 5 to 9"])

    def test_every_allowed_form_passes(self):
        for line in (
            "Pinned a.cs@abc1234:12 and a.cs@" + SHA40 + ":12-20, a.cs@abc1234:12,15.",
            "A pinned cite a.cs@abc1234:12 and the prose line 5 that explains it.",
            f"https://github.com/o/r/blob/{SHA40}/src/x.cs#L10-L20",
            f"https://github.com/o/r/blame/{SHA40}/src/x.cs#L10",
            "Listens on localhost:8080 and db.internal:5432, at 12:30, host.example.com:443.",
            "Review format: `path:line` plus a short reason; `path:line` has no number.",
            "Anchor: path + `## Heading`, e.g. `Program.cs` + `MapGroup`.",
            "file.md:Heading and a.cs: note and #lowercase and #l12",
            "The line 5 of the sentence is about no file at all.",
            "Version x.cs 1.5, line 1.5 of Makefile is a decimal.",
            "A file with an unknown extension a.unknownext:12 is not seen.",
            "See the line item and the next lines of Program.cs.",
        ):
            with self.subTest(line=line):
                self.assertEqual(cl.citations(line), [], line)

    def test_a_file_name_that_merely_ends_like_an_extension_is_not_a_file(self):
        self.assertEqual(cl.citations("foo.pyc:5 and bar.mdx:7"), [])


class ScanTests(unittest.TestCase):
    def scan(self, files):
        with tempfile.TemporaryDirectory() as tmp:
            write(Path(tmp), files)
            return cl.scan(Path(tmp))

    def test_scope_is_markdown_under_the_framework_folders_claude_md_and_the_root_readme(self):
        bad = "See a.cs:12.\n"
        files = {p: bad for p in (".claude/agents/x.md", ".claude/skills/s/reference/r.md", "docs/a/b.md", "kb/chunks/c.md",
                                  "questions/records/q.md", "CLAUDE.md", "src/Api/CLAUDE.md", "README.md")}
        out_of_scope = {p: bad for p in ("src/notes.md", "frontend/README.md", "docs/a.txt", "node_modules/p/CLAUDE.md",
                                         ".claude/worktrees/w/CLAUDE.md", "scripts/x.md", "docs/node_modules/x.md")}
        found = self.scan({**files, **out_of_scope})
        self.assertEqual(sorted(h.split(":")[0] for h in found), sorted(files))
        self.assertTrue(all(h.endswith("'a.cs:12'") for h in found))

    def test_the_hit_names_file_and_line(self):
        found = self.scan({"docs/a.md": "fine\nsee x.py:3\n"})
        self.assertEqual(found, ["docs/a.md:2: cites a line number: 'x.py:3'"])

    def test_a_clean_tree_has_no_hits(self):
        self.assertEqual(self.scan({"docs/a.md": "Name the path plus an anchor: `x.py` `main`.\n", "CLAUDE.md": "ok\n"}), [])

    def test_untracked_files_count_ignored_ones_do_not_and_caller_git_variables_are_not_used(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            env = {**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")}, **ISOLATED_GIT}
            subprocess.run(["git", "init", "-q", str(repo)], check=True, env=env)
            subprocess.run(["git", "-C", str(repo), "config", "core.excludesFile", os.devnull], check=True, env=env)
            write(repo, {".gitignore": "docs/ignored.md\n", "docs/new.md": "x.py:3\n", "docs/ignored.md": "x.py:3\n"})
            with mock.patch.dict(os.environ, {"GIT_DIR": str(repo / "nowhere"), "GIT_INDEX_FILE": str(repo / "nowhere")}):
                found = cl.scan(repo)
        self.assertEqual([h.split(":")[0] for h in found], ["docs/new.md"])


class RepoFilesTests(unittest.TestCase):
    def test_a_git_checkout_without_a_git_binary_falls_back_to_the_walk(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as empty:
            repo = Path(tmp)
            (repo / ".git").mkdir()
            write(repo, {"docs/a.md": "x\n", "node_modules/p/CLAUDE.md": "x\n", ".claude/agents/b.md": "x\n"})
            with mock.patch.dict(os.environ, {"PATH": empty}):  # an empty directory: no `git` on the path
                found = cl.repo_files(repo)
        self.assertEqual(found, [".claude/agents/b.md", "docs/a.md"])


class MainTests(unittest.TestCase):
    def run_main(self, root: Path):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = cl.main(["--root", str(root)])
        return code, out.getvalue()

    def test_exit_1_with_hits_and_0_without(self):
        with tempfile.TemporaryDirectory() as tmp:
            write(Path(tmp), {"docs/a.md": "x.py:3\n"})
            code, out = self.run_main(Path(tmp))
            self.assertEqual(code, 1)
            self.assertIn("docs/a.md:1:", out)
            write(Path(tmp), {"docs/a.md": "x.py@abc1234:3\n"})
            self.assertEqual(self.run_main(Path(tmp)), (0, "line citations: none\n"))

    def test_a_root_that_is_not_a_directory_is_exit_2(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(self.run_main(Path(tmp) / "missing")[0], 2)


if __name__ == "__main__":
    unittest.main()
