"""Tests for scripts/check_preservation.py. Run: python3 -m unittest discover -s scripts/tests"""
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

import check_preservation as cp  # noqa: E402

ISOLATED_GIT = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}  # the developer's global config (gpgsign, hooks, excludes) must not apply
ENV = {**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")}, **ISOLATED_GIT}
def setUpModule():
    """The temporary repositories must not depend on the developer's git configuration (signing, hooks path, init branch)."""
    patcher = mock.patch.dict(os.environ, {"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull})
    patcher.start()
    unittest.addModuleCleanup(patcher.stop)


DOC = ".claude/agents/a.md"
SKILL = ".claude/skills/s/SKILL.md"
BEFORE = """# Title

## Rules

Decision OD-044 and BQ-001 hold; TQ-2, VS-3, BC-4 and QF-5 too. Immutable Rule 4 applies.
Run `dotnet build Quorum.slnx` within 30 minutes; keep files under 16 KB and 85% coverage.
See `src/Api/Program.cs:42`.

```
`not-a-token-in-a-fence` 99 lines
```
"""


def write(repo: Path, files: dict[str, str]) -> None:
    for rel, text in files.items():
        (repo / rel).parent.mkdir(parents=True, exist_ok=True)
        (repo / rel).write_text(text, encoding="utf-8")


class RepoTestCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.repo = Path(self._tmp.name).resolve()
        self.git("init", "-q")
        self.git("config", "user.email", "t@example.com")
        self.git("config", "user.name", "tester")
        self.git("config", "core.excludesFile", os.devnull)  # the code under test strips GIT_*: no global excludes either
        write(self.repo, {DOC: BEFORE, SKILL: "# Skill\n"})
        self.commit()

    def git(self, *args):
        subprocess.run(["git", "-C", str(self.repo), *args], check=True, env=ENV, capture_output=True)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "x")

    def run_cli(self, *argv, cwd=None):
        out, err = io.StringIO(), io.StringIO()
        # a hook or an outer git command exports GIT_*; the script must not follow them into another repository
        with mock.patch.dict(os.environ, {"GIT_DIR": str(self.repo / "nowhere"), "GIT_INDEX_FILE": str(self.repo / "nowhere")}), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = cp.main(list(argv), cwd=cwd or self.repo)
        return code, out.getvalue(), err.getvalue()

    def edit(self, old: str, new: str, rel: str = DOC):
        path = self.repo / rel
        text = path.read_text(encoding="utf-8")
        self.assertIn(old, text)
        path.write_text(text.replace(old, new), encoding="utf-8")


class ExtractTests(unittest.TestCase):
    def test_each_token_kind_is_found(self):
        found = cp.extract(BEFORE)
        for pair in (("id", "OD-044"), ("id", "BQ-001"), ("id", "TQ-2"), ("id", "VS-3"), ("id", "BC-4"), ("id", "QF-5"),
                     ("rule", "Immutable Rule 4"), ("heading", "Title"), ("heading", "Rules"),
                     ("code", "dotnet build Quorum.slnx"), ("number", "30 minutes"), ("number", "16 KB"), ("number", "85%")):
            self.assertIn(pair, found)

    def test_the_plural_rule_form_gives_one_token_per_number(self):
        found = cp.extract("Immutable Rules 5, 6 and Immutable Rules 1 and 2; Immutable Rule 4.\n")
        self.assertEqual({t for k, t in found if k == "rule"}, {f"Immutable Rule {n}" for n in (1, 2, 4, 5, 6)})

    def test_line_pointers_are_not_part_of_a_code_token_and_fences_are_not_read(self):
        found = cp.extract(BEFORE)
        self.assertIn(("code", "src/Api/Program.cs"), found)
        self.assertNotIn(("code", "src/Api/Program.cs:42"), found)
        self.assertNotIn(("code", "not-a-token-in-a-fence"), found)
        self.assertNotIn(("number", "99 lines"), found)

    def test_a_host_and_port_keeps_its_port_while_a_file_line_pointer_is_dropped(self):
        found = cp.extract("`localhost:5432` and `db.example.com:443` and `src/a.py:12-20` and `Program.cs:5`\n")
        codes = {t for k, t in found if k == "code"}
        self.assertEqual(codes, {"localhost:5432", "db.example.com:443", "src/a.py", "Program.cs"})

    def test_other_ids_and_short_or_letterless_spans_are_not_tokens(self):
        found = cp.extract("ZZ-001 and XOD-1 and `ab` and `1234` and OD-1x\n")
        self.assertEqual(found, set())


class CheckTests(RepoTestCase):
    def test_an_unchanged_doc_passes(self):
        code, out, _ = self.run_cli(DOC)
        self.assertEqual(code, 0, out)
        self.assertIn("Nothing dropped.", out)

    def test_each_dropped_kind_fails_naming_token_and_file(self):
        for old, new, kind, token in (
            ("OD-044 and ", "", "id", "OD-044"),
            ("Immutable Rule 4", "the fourth rule", "rule", "Immutable Rule 4"),
            ("`dotnet build Quorum.slnx`", "the build", "code", "dotnet build Quorum.slnx"),
            ("within 30 minutes", "soon", "number", "30 minutes"),
            ("## Rules", "Rules", "heading", "Rules"),
        ):
            with self.subTest(kind=kind):
                self.edit(old, new)
                code, out, _ = self.run_cli(DOC)
                self.assertEqual(code, 1, out)
                self.assertIn(f"[{kind}] {token}  (from {DOC})", out)
                self.git("checkout", "-q", "--", DOC)

    def test_a_rewrite_that_keeps_the_text_without_backticks_or_with_other_wording_around_a_number_passes(self):
        self.edit("`dotnet build Quorum.slnx` within 30 minutes", "dotnet build Quorum.slnx, at most 30 minutes")
        self.assertEqual(self.run_cli(DOC)[0], 0)

    def test_a_number_inside_a_longer_number_does_not_count_as_kept(self):
        self.edit("within 30 minutes", "within 130 minutes")
        code, out, _ = self.run_cli(DOC)
        self.assertEqual(code, 1)
        self.assertIn("[number] 30 minutes", out)

    def test_500_rows_is_not_found_inside_1_500_rows(self):
        self.edit("Run `dotnet", "Reads at most 500 rows. Run `dotnet")
        self.commit()
        self.edit("500 rows", "1,500 rows")
        code, out, _ = self.run_cli(DOC)
        self.assertEqual(code, 1, out)
        self.assertIn("[number] 500 rows", out)
        self.edit("1,500 rows", "500 rows")
        self.assertEqual(self.run_cli(DOC)[0], 0)

    def test_a_removed_dash_token_is_allowed_with_the_joined_form_and_the_hint_says_so(self):
        self.edit("Run `dotnet", "Pass `--no-restore` or `--verbosity`. Run `dotnet")
        self.commit()
        self.edit("Pass `--no-restore` or `--verbosity`. ", "")
        code, out, _ = self.run_cli(DOC)
        self.assertEqual(code, 1)
        self.assertIn("--allow=TOKEN for a token that starts with a dash", out)
        code, out, _ = self.run_cli(DOC, "--allow=--no-restore")
        self.assertEqual(code, 1, out)  # --verbosity is still dropped: one option does not excuse the other token
        self.assertIn("[code] --verbosity", out)
        self.assertIn("Allowed removals (1):", out)

    def test_several_allow_options_accumulate_and_mix_with_lists(self):
        self.edit("Run `dotnet", "Pass `--no-restore` or `--verbosity`. Run `dotnet")
        self.commit()
        self.edit("Pass `--no-restore` or `--verbosity`. ", "")
        code, out, _ = self.run_cli(DOC, "--allow=--no-restore", "--allow=--verbosity")
        self.assertEqual((code, "Allowed removals (2):" in out), (0, True), out)
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as raised:  # a bare dash token is an option
            self.run_cli(DOC, "--allow=--no-restore", "--allow", "--verbosity")
        self.assertEqual(raised.exception.code, 2)

    def test_a_changed_port_is_a_drop(self):
        self.edit("Run `dotnet", "Listens on `localhost:5432`. Run `dotnet")
        self.commit()
        self.edit("localhost:5432", "localhost:5433")
        code, out, _ = self.run_cli(DOC)
        self.assertEqual(code, 1, out)
        self.assertIn("[code] localhost:5432", out)

    def test_a_changed_line_pointer_alone_is_not_a_drop(self):
        self.edit("Program.cs:42", "Program.cs:77")
        self.assertEqual(self.run_cli(DOC)[0], 0)

    def test_a_token_moved_to_another_tracked_doc_passes(self):
        self.edit("Decision OD-044 and BQ-001 hold;", "Decision BQ-001 holds;")
        self.edit("# Skill\n", "# Skill\n\nOD-044 lives here now.\n", SKILL)
        self.assertEqual(self.run_cli(DOC)[0], 0)

    def test_a_token_moved_to_a_new_untracked_doc_passes(self):
        self.edit("Decision OD-044 and BQ-001 hold;", "Decision BQ-001 holds;")
        write(self.repo, {".claude/skills/new/SKILL.md": "# New\n\nOD-044 moved here.\n"})
        self.assertEqual(self.run_cli(DOC)[0], 0)

    def test_a_token_moved_only_to_a_file_that_is_not_a_framework_doc_fails(self):
        self.edit("Decision OD-044 and BQ-001 hold;", "Decision BQ-001 holds;")
        write(self.repo, {"docs/notes.md": "OD-044\n", "node_modules/p/CLAUDE.md": "OD-044\n", ".gitignore": "ignored/\n",
                          "ignored/CLAUDE.md": "OD-044\n"})
        self.assertEqual(self.run_cli(DOC)[0], 1)

    def test_a_rule_reworded_from_singular_to_plural_form_is_kept(self):
        self.edit("Immutable Rule 4 applies", "Immutable Rules 3, 4 apply")
        self.assertEqual(self.run_cli(DOC)[0], 0)

    def test_a_heading_demoted_to_plain_text_is_dropped(self):
        self.edit("## Rules", "Rules")
        self.assertEqual(self.run_cli(DOC)[0], 1)

    def test_allow_reports_the_removal_as_allowed_and_exits_0(self):
        self.edit("Decision OD-044 and BQ-001 hold;", "Decision BQ-001 holds;")
        code, out, _ = self.run_cli(DOC, "--allow", "OD-044", "nothing-else")
        self.assertEqual(code, 0, out)
        self.assertIn("Allowed removals (1):", out)
        self.assertIn("[id] OD-044", out)

    def test_an_allowed_token_does_not_excuse_another_drop(self):
        self.edit("Decision OD-044 and BQ-001 hold;", "Decision holds;")
        code, out, _ = self.run_cli(DOC, "--allow", "OD-044")
        self.assertEqual(code, 1)
        self.assertIn("DROPPED", out)
        self.assertIn("[id] BQ-001", out)

    def test_changed_checks_edited_docs_and_ignores_new_ones(self):
        self.edit("OD-044 and ", "")
        write(self.repo, {".claude/agents/new.md": "# New\n"})
        code, out, _ = self.run_cli("--changed")
        self.assertEqual(code, 1)
        self.assertIn("Checked 1 framework doc(s).", out)

    def test_changed_includes_a_deleted_doc(self):
        (self.repo / DOC).unlink()
        code, out, _ = self.run_cli("--changed")
        self.assertEqual(code, 1, out)
        self.assertIn(f"[id] OD-044  (from {DOC})", out)

    def test_changed_ignores_edits_outside_the_framework_docs(self):
        write(self.repo, {"docs/a.md": "x\n"})
        self.git("add", "-A")
        self.assertTrue(self.run_cli("--changed")[1].startswith("Checked 0 framework doc(s).\nNothing dropped.\n"))

    def test_changed_with_nothing_changed_checks_nothing(self):
        code, out, _ = self.run_cli("--changed")
        self.assertEqual(code, 0)
        self.assertTrue(out.startswith("Checked 0 framework doc(s).\nNothing dropped.\n"), out)
        self.assertIn("Notice: nothing was compared", out)
        self.assertIn("--base-ref origin/main", out)

    def test_nothing_compared_against_another_ref_has_the_notice_without_the_suggestion(self):
        code, out, _ = self.run_cli("--changed", "--base-ref", "HEAD~0")
        self.assertEqual(code, 0)
        self.assertIn("Notice: nothing was compared (no checked doc exists at ", out)
        self.assertIn("the merge base of HEAD~0 and HEAD).", out)
        self.assertNotIn("origin/main", out)

    def test_no_notice_when_a_doc_was_compared(self):
        self.assertNotIn("Notice", self.run_cli(DOC)[1])

    def test_a_drop_that_is_already_committed_is_found_with_base_ref_and_hinted_without_it(self):
        self.edit("OD-044 and ", "")
        self.commit()
        code, out, _ = self.run_cli("--changed")
        self.assertEqual(code, 0)
        self.assertIn("--base-ref origin/main", out)
        code, out, _ = self.run_cli("--changed", "--base-ref", "HEAD~1")
        self.assertEqual(code, 1, out)
        self.assertIn(f"[id] OD-044  (from {DOC})", out)
        self.assertNotIn("Notice", out)

    def test_base_ref_selects_the_before_version(self):
        self.edit("OD-044 and ", "")
        self.commit()
        self.assertEqual(self.run_cli(DOC)[0], 0)  # HEAD already lacks it
        self.assertEqual(self.run_cli(DOC, "--base-ref", "HEAD~1")[0], 1)

    def test_a_path_relative_to_the_current_directory_is_resolved(self):
        self.edit("OD-044 and ", "")
        self.assertEqual(self.run_cli("a.md", cwd=self.repo / ".claude" / "agents")[0], 1)

    def test_a_doc_absent_at_the_ref_is_skipped(self):
        write(self.repo, {".claude/agents/new.md": "OD-099\n"})
        code, out, _ = self.run_cli(".claude/agents/new.md")
        self.assertEqual((code, "Checked 0 framework doc(s)." in out), (0, True))
        self.assertIn("Notice: nothing was compared", out)


class DivergedBaseTests(RepoTestCase):
    """A branch behind main: main gained tokens after the fork, which the branch is not blamed for."""

    def setUp(self):
        super().setUp()
        self.git("branch", "-M", "main")
        self.fork = subprocess.run(["git", "-C", str(self.repo), "rev-parse", "HEAD"], check=True, env=ENV,
                                   capture_output=True, text=True).stdout.strip()
        self.git("checkout", "-q", "-b", "feature")
        self.git("checkout", "-q", "main")
        self.edit("Run `dotnet build", "Main-only token OD-777. Run `dotnet build")  # main adds a token after the fork
        self.commit()
        self.git("checkout", "-q", "feature")

    def test_a_token_main_added_after_the_fork_is_not_reported_when_the_branch_does_not_touch_the_doc(self):
        code, out, _ = self.run_cli(DOC, "--base-ref", "main")
        self.assertEqual(code, 0, out)
        self.assertIn(f"Base: {self.fork[:12]} (merge base of main and HEAD).", out)
        self.assertNotIn("OD-777", out)
        self.assertEqual(self.run_cli("--changed", "--base-ref", "main")[0], 0)

    def test_a_token_the_branch_itself_dropped_is_still_reported(self):
        self.edit("OD-044 and ", "")
        self.commit()
        code, out, _ = self.run_cli(DOC, "--base-ref", "main")
        self.assertEqual(code, 1, out)
        self.assertIn(f"[id] OD-044  (from {DOC})", out)
        self.assertNotIn("OD-777", out)
        self.assertIn(f"Base: {self.fork[:12]}", out)
        self.assertEqual(self.run_cli("--changed", "--base-ref", "main")[0], 1)

    def test_a_doc_main_added_after_the_fork_is_not_a_path_that_is_missing(self):
        self.git("checkout", "-q", "main")
        write(self.repo, {".claude/agents/main-only.md": "OD-888\n"})
        self.commit()
        self.git("checkout", "-q", "feature")
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(self.run_cli(".claude/agents/main-only.md", "--base-ref", "main")[0], 2)

    def test_without_a_merge_base_it_is_exit_2_with_a_clear_message(self):
        self.git("checkout", "-q", "--orphan", "unrelated")
        self.git("rm", "-rqf", ".")
        write(self.repo, {"CLAUDE.md": "# Other\n"})
        self.commit()
        self.git("checkout", "-q", "feature")
        code, out, err = self.run_cli(DOC, "--base-ref", "unrelated")
        self.assertEqual((code, out), (2, ""))
        self.assertIn("no merge base between 'unrelated' and HEAD", err)


class UsageErrorTests(RepoTestCase):
    def test_exit_2_cases(self):
        outside = Path(tempfile.gettempdir()) / "elsewhere.md"
        for argv in ([], ["--allow", "x"], [DOC, "--base-ref", "nope"], ["README.md"], [str(outside)], ["docs/x.md"]):
            with self.subTest(argv=argv), contextlib.redirect_stderr(io.StringIO()):
                try:
                    code = self.run_cli(*argv)[0]
                except SystemExit as exit_:  # argparse reports a missing PATH and --changed itself
                    code = exit_.code
                self.assertEqual(code, 2)

    def test_a_path_that_exists_neither_at_the_ref_nor_on_disk_is_exit_2_and_named(self):
        with contextlib.redirect_stderr(io.StringIO()):
            code, out, err = self.run_cli(".claude/agents/typo.md")
        self.assertEqual((code, out), (2, ""))
        self.assertIn(".claude/agents/typo.md", err)

    def test_a_path_present_at_the_ref_but_deleted_from_disk_is_checked(self):
        (self.repo / DOC).unlink()
        self.assertEqual(self.run_cli(DOC)[0], 1)

    def test_exit_2_outside_a_git_repository(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(self.run_cli("CLAUDE.md", cwd=Path(tmp))[0], 2)


class FrameworkDocTests(unittest.TestCase):
    def test_which_paths_are_framework_docs(self):
        for rel in (".claude/agents/a.md", ".claude/agents/_SHARED-PATTERNS.md", ".claude/skills/s/SKILL.md",
                    ".claude/skills/s/reference/r.md", "CLAUDE.md", "src/Api/CLAUDE.md"):
            self.assertTrue(cp.is_framework_doc(rel), rel)
        for rel in ("README.md", "docs/a.md", "kb/chunks/c.md", ".claude/settings.json", ".claude/agents/a.txt",
                    "node_modules/p/CLAUDE.md", ".claude/worktrees/w/CLAUDE.md", "src/bin/CLAUDE.md"):
            self.assertFalse(cp.is_framework_doc(rel), rel)


if __name__ == "__main__":
    unittest.main()
