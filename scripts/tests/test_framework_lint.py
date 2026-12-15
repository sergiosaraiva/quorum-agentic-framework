"""Tests for scripts/framework_lint.py. Run: python3 -m unittest discover -s scripts/tests"""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import framework_lint as fl  # noqa: E402

ISOLATED_GIT = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}  # the developer's global config must not apply
GOOD_AGENT = "---\nname: {n}\ndescription: Does a thing\nmodel: sonnet\ntools: Read, Grep\n---\n\n# Body\n"
GOOD_SKILL = "---\nname: {n}\ndescription: Does a thing\n---\n\n# Body\n"
INDEX = "# Index\n\n| Skill | Purpose | Used by |\n|---|---|---|\n{rows}"


def build(root: Path, agents: dict[str, str], skills: dict[str, str], index_rows: list[str] | None = None) -> Path:
    (root / "agents").mkdir(parents=True)
    (root / "skills").mkdir(parents=True)
    for name, text in agents.items():
        (root / "agents" / f"{name}.md").write_text(text, encoding="utf-8")
    for name, text in skills.items():
        (root / "skills" / name).mkdir()
        (root / "skills" / name / "SKILL.md").write_text(text, encoding="utf-8")
    rows = index_rows if index_rows is not None else list(skills)
    (root / "skills" / "SKILL-INDEX.md").write_text(
        INDEX.format(rows="".join(f"| {r} | x | y |\n" for r in rows)), encoding="utf-8")
    return root


class LintTests(unittest.TestCase):
    def run_lint(self, agents, skills, index_rows=None, strict=False):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", agents, skills, index_rows)
            return fl.lint(root, strict)

    def test_clean_framework_passes(self):
        r = self.run_lint({"a": GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
        self.assertEqual((r.errors, r.warnings), ([], []))

    def test_name_must_match_file_and_folder(self):
        r = self.run_lint({"a": GOOD_AGENT.format(n="other")}, {"s": GOOD_SKILL.format(n="wrong")})
        self.assertEqual(sum("must equal" in e for e in r.errors), 2)

    def test_description_over_1024_is_an_error(self):
        long_skill = "---\nname: s\ndescription: " + "x" * 1025 + "\n---\nbody\n"
        r = self.run_lint({}, {"s": long_skill})
        self.assertTrue(any("1025 characters" in e for e in r.errors))

    def test_unquoted_colon_in_description_is_invalid_yaml(self):
        bad = "---\nname: s\ndescription: Use when: the user asks\n---\nbody\n"
        r = self.run_lint({}, {"s": bad})
        self.assertTrue(any('": "' in e for e in r.errors))

    def test_quoted_colon_is_fine(self):
        ok = '---\nname: s\ndescription: "Use when: the user asks"\n---\nbody\n'
        self.assertEqual(self.run_lint({}, {"s": ok}).errors, [])

    def test_missing_frontmatter_and_unclosed_frontmatter(self):
        r = self.run_lint({"a": "# no frontmatter\n"}, {"s": "---\nname: s\ndescription: d\nno closing\n"})
        self.assertEqual(sum("missing frontmatter" in e for e in r.errors), 2)

    def test_dash_inside_description_does_not_confuse_parsing(self):
        ok = "---\nname: s\ndescription: a --- b -- c\n---\nbody --- more\n"
        self.assertEqual(self.run_lint({}, {"s": ok}).errors, [])

    def test_duplicate_key_is_an_error(self):
        dup = "---\nname: s\nname: s\ndescription: d\n---\nbody\n"
        self.assertTrue(any("duplicate key" in e for e in self.run_lint({}, {"s": dup}).errors))

    def test_agent_model_must_be_known(self):
        bad = GOOD_AGENT.format(n="a").replace("sonnet", "gpt")
        self.assertTrue(any("model" in e for e in self.run_lint({"a": bad}, {}).errors))

    def test_agent_tools_must_not_include_agent_or_askuserquestion(self):
        bad = GOOD_AGENT.format(n="a").replace("Read, Grep", "Read, Agent, AskUserQuestion, Grep")
        errors = self.run_lint({"a": bad}, {}).errors
        self.assertTrue(any("Agent, AskUserQuestion" in e for e in errors))

    def test_tool_named_like_agent_prefix_is_not_flagged(self):
        ok = GOOD_AGENT.format(n="a").replace("Read, Grep", "Read, mcp__x__Agent_thing")
        self.assertEqual(self.run_lint({"a": ok}, {}).errors, [])

    def test_block_list_tools_are_checked(self):
        bad = "---\nname: a\ndescription: d\nmodel: opus\ntools:\n  - Read\n  - Agent\n---\nbody\n"
        self.assertTrue(any("Agent" in e for e in self.run_lint({"a": bad}, {}).errors))

    def test_index_must_match_skill_folders(self):
        r = self.run_lint({}, {"s": GOOD_SKILL.format(n="s"), "t": GOOD_SKILL.format(n="t")}, index_rows=["s", "ghost"])
        text = "\n".join(r.errors)
        self.assertIn("'t' exists but is not listed", text)
        self.assertIn("lists 'ghost'", text)

    def test_oversize_files_warn_and_strict_errors(self):
        big_skill = GOOD_SKILL.format(n="s") + "x" * (8 * 1024)
        warn = self.run_lint({}, {"s": big_skill})
        self.assertEqual(warn.errors, [])
        self.assertEqual(len(warn.warnings), 1)
        self.assertEqual(len(self.run_lint({}, {"s": big_skill}, strict=True).errors), 1)

    def test_shared_patterns_file_is_not_treated_as_an_agent(self):
        with mock.patch.object(fl, "NO_BASH_AGENTS", ()), mock.patch.object(fl, "REVIEWER_AGENTS", ()), \
                mock.patch.object(fl, "PROBE_AGENTS", ()):
            r = self.run_lint({"_SHARED-PATTERNS": "# no frontmatter, shared document\nField `unverified` here; `probe_requests`.\n7. KB MCP unreachable: stop\n## Common Tool Permissions\n"}, {})
        self.assertEqual(r.errors, [])

    def test_skill_folder_without_skill_md_is_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {}, {})
            (root / "skills" / "empty").mkdir()
            self.assertTrue(any("no SKILL.md" in e for e in fl.lint(root).errors))

    def test_only_filter_lints_just_the_given_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": "# broken\n", "b": GOOD_AGENT.format(n="b")}, {})
            r = fl.lint(root, only={(root / "agents" / "b.md").resolve()})
            self.assertEqual(r.errors, [])


def setUpModule():
    """The temporary repositories must not depend on the developer's git configuration (signing, hooks path, init branch)."""
    patcher = mock.patch.dict(os.environ, {"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull})
    patcher.start()
    unittest.addModuleCleanup(patcher.stop)


class ParserTests(unittest.TestCase):
    def test_folded_block_and_flow_list(self):
        data, errors = fl.parse_frontmatter("name: x\ndescription: >\n  one\n  two\ntopics: [a, b]\n")
        self.assertEqual(errors, [])
        self.assertEqual(data["description"], "one two")
        self.assertEqual(data["topics"], ["a", "b"])

    def test_unterminated_quote_is_reported(self):
        _, errors = fl.parse_frontmatter('name: x\ndescription: "oops\n')
        self.assertTrue(errors)


class ToolNameTests(unittest.TestCase):
    def test_names_are_cut_before_parentheses(self):
        self.assertEqual(fl.tool_names("Read, Agent(worker, other), Bash(git diff:*)"), ["Read", "Agent", "Bash"])
        self.assertEqual(fl.tool_names(["Agent(x)", "Grep"]), ["Agent", "Grep"])

    def test_agent_with_argument_is_flagged(self):
        bad = "---\nname: a\ndescription: d\nmodel: opus\ntools: Read, Agent(worker, helper), Grep\n---\nbody\n"
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": bad}, {})
            self.assertTrue(any("Agent" in e for e in fl.lint(root).errors))

    def test_agent_prefix_of_another_tool_is_not_flagged(self):
        self.assertEqual(fl.tool_names("AgentSmith, mcp__x__Agent"), ["AgentSmith", "mcp__x__Agent"])


class StagedTests(unittest.TestCase):
    """Uses a throwaway git repository: --staged must lint the staged blob, not the working tree."""

    def setUp(self):
        import subprocess
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        self.git = lambda *a: subprocess.run(["git", *a], cwd=self.repo, check=True, capture_output=True, text=True)
        self.git("init", "-q")
        self.root = build(self.repo / ".claude", {"a": GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
        self.agent = self.root / "agents" / "a.md"

    def tearDown(self):
        self.tmp.cleanup()

    def run_staged(self):
        paths = {(self.repo / p).resolve() for p in fl.staged_paths(self.repo)}
        return fl.lint(self.root, only=paths, reader=fl.staged_reader(self.repo))

    def test_staged_bad_blob_is_reported_even_if_working_tree_was_fixed(self):
        self.agent.write_text(GOOD_AGENT.format(n="a").replace("sonnet", "gpt"), encoding="utf-8")
        self.git("add", ".")
        self.agent.write_text(GOOD_AGENT.format(n="a"), encoding="utf-8")  # fixed, but not staged
        self.assertTrue(any("model" in e for e in self.run_staged().errors))

    def test_staged_good_blob_passes_even_if_working_tree_is_broken(self):
        self.git("add", ".")
        self.agent.write_text("# broken, unstaged edit\n", encoding="utf-8")
        self.assertEqual(self.run_staged().errors, [])

    def test_only_staged_files_are_linted(self):
        self.git("add", ".")
        (self.root / "agents" / "b.md").write_text("# untracked and broken\n", encoding="utf-8")
        self.assertEqual(self.run_staged().errors, [])

    def test_staged_agent_tool_with_argument_is_reported(self):
        self.agent.write_text(GOOD_AGENT.format(n="a").replace("Read, Grep", "Read, Agent(w)"), encoding="utf-8")
        self.git("add", ".")
        self.assertTrue(any("Agent" in e for e in self.run_staged().errors))

    def test_staged_deletion_of_a_skill_is_seen_and_checks_the_index(self):
        self.git("add", ".")
        self.git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", "base",
                 "--no-verify")
        self.git("rm", "-rq", ".claude/skills/s")
        self.assertIn(".claude/skills/s/SKILL.md", fl.staged_paths(self.repo))
        errors = self.run_staged().errors
        self.assertTrue(any("lists 's'" in e for e in errors), errors)  # SKILL-INDEX.md still lists the skill

    def test_staged_deletion_kept_in_the_working_tree_is_not_read_and_still_checks_the_index(self):
        # `git rm --cached` removes the path from the index but leaves the file: reading `git show :path` would fail
        self.git("add", ".")
        self.git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", "base",
                 "--no-verify")
        self.git("rm", "-rq", "--cached", ".claude/skills/s", ".claude/agents/a.md")
        self.assertTrue((self.root / "skills" / "s" / "SKILL.md").exists())
        errors = self.run_staged().errors  # must not raise OSError
        self.assertTrue(any("lists 's'" in e for e in errors), errors)


class FrontmatterVocabularyTests(unittest.TestCase):
    def run_lint(self, agents=None, skills=None, strict=False, extra=None):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", agents or {}, skills or {})
            for rel, data in (extra or {}).items():
                path = root / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            return fl.lint(root, strict)

    def agent_with(self, tools):
        return GOOD_AGENT.format(n="a").replace("Read, Grep", tools)

    def test_unknown_tool_name_is_a_warning_and_an_error_with_strict(self):
        report = self.run_lint({"a": self.agent_with("Read, Grpe")})
        self.assertFalse(any("unknown tool" in e for e in report.errors), report.errors)
        self.assertTrue(any("unknown tool 'Grpe'" in w for w in report.warnings), report.warnings)
        strict = self.run_lint({"a": self.agent_with("Read, Grpe")}, strict=True)
        self.assertTrue(any("unknown tool 'Grpe'" in e for e in strict.errors), strict.errors)

    def test_legacy_task_tool_is_an_error_that_suggests_agent(self):
        errors = self.run_lint({"a": self.agent_with("Read, Task")}).errors
        self.assertTrue(any("'Task'" in e and "'Agent'" in e for e in errors), errors)

    def test_builtin_and_mcp_tools_are_accepted(self):
        tools = ", ".join(t for t in fl.KNOWN_TOOLS if t != "Agent") + ", mcp__qa-kb__search, Bash(git diff:*)"
        self.assertEqual(self.run_lint({"a": self.agent_with(tools)}).errors, [])

    def test_agent_tool_keeps_its_own_forbidden_error_not_unknown(self):
        errors = self.run_lint({"a": self.agent_with("Read, Agent")}).errors
        self.assertTrue(any("must not list Agent" in e for e in errors))
        self.assertFalse(any("unknown tool" in e for e in errors))

    def test_permission_mode_is_validated(self):
        base = GOOD_AGENT.format(n="a")
        for mode in fl.PERMISSION_MODES:
            ok = base.replace("tools:", f"permissionMode: {mode}\ntools:")
            self.assertEqual(self.run_lint({"a": ok}).errors, [], mode)
        bad = base.replace("tools:", "permissionMode: yolo\ntools:")
        self.assertTrue(any("permissionMode 'yolo'" in e for e in self.run_lint({"a": bad}).errors))

    def test_unknown_frontmatter_keys_warn_for_agents_and_skills_even_when_strict(self):
        agent = GOOD_AGENT.format(n="a").replace("tools:", "permisionMode: plan\ntools:")
        skill = GOOD_SKILL.format(n="s").replace("description:", "allowed_tools: Read\ndescription:")
        r = self.run_lint({"a": agent}, {"s": skill}, strict=True)
        self.assertEqual(r.errors, [])
        text = "\n".join(r.warnings)
        self.assertIn("permisionMode", text)
        self.assertIn("allowed_tools", text)

    def test_known_keys_do_not_warn(self):
        agent = GOOD_AGENT.format(n="a").replace("tools:", "effort: high\ncolor: blue\nmaxTurns: 5\ntools:")
        skill = GOOD_SKILL.format(n="s").replace("description:", "when_to_use: x\nallowed-tools: Read\ndescription:")
        self.assertEqual(self.run_lint({"a": agent}, {"s": skill}).warnings, [])


class SizeAndLayoutTests(unittest.TestCase):
    def run_lint(self, agents=None, skills=None, strict=False, extra=None):
        return FrontmatterVocabularyTests.run_lint(self, agents, skills, strict, extra)

    def test_crlf_does_not_inflate_the_size(self):
        lf = GOOD_SKILL.format(n="s") + "x\n" * 3000  # about 6 KB with LF, about 9 KB with CRLF
        self.assertLess(len(lf.encode()), fl.MAX_SKILL_BYTES)
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {}, {"s": GOOD_SKILL.format(n="s")})
            (root / "skills" / "s" / "SKILL.md").write_bytes(lf.replace("\n", "\r\n").encode())
            r = fl.lint(root)
        self.assertEqual((r.errors, r.warnings), ([], []))

    def test_supporting_skill_markdown_is_size_checked_as_warning_only(self):
        big = b"x" * (fl.MAX_SKILL_SUPPORT_BYTES + 1)
        r = self.run_lint(skills={"s": GOOD_SKILL.format(n="s")}, strict=True,
                          extra={"skills/s/reference/big.md": big, "skills/s/reference/small.md": b"ok"})
        self.assertEqual(r.errors, [])
        self.assertEqual(len(r.warnings), 1)
        self.assertIn("big.md", r.warnings[0])

    def test_markdown_in_an_agents_subfolder_warns(self):
        r = self.run_lint(agents={"a": GOOD_AGENT.format(n="a")}, extra={"agents/team/helper.md": b"# nested\n"})
        self.assertEqual(r.errors, [])
        self.assertTrue(any("helper.md" in w and "subfolder" in w for w in r.warnings), r.warnings)


SHARED = """# Shared
Field `unverified` (optional list): defined here. Subagent Limits: `probe_requests` entries.
7. KB MCP unreachable (sole statement), in order:
   - First, agents with `Bash` use `python3 scripts/kb/search.py "<q>"`.
   - Neither works, authoring agents (`doc-writer`): stop.
   - Reviewing agents (`doc-reviewer`): list unverified.

## Common Tool Permissions

| Agent class | Tools |
|---|---|
| Analysts (`doc-analyst`) | Read, Grep, Glob |

## Next

What blocks.
"""
KB = "mcp__business-kb__search, mcp__qa-kb__get"


REVIEWER_BODY = "| KB unreachable | `_SHARED-PATTERNS.md` Never Invent rule 7 |\n\"unverified\": [\"optional\"]\n"


def agent(n, tools, body="| KB unreachable | `_SHARED-PATTERNS.md` Never Invent rule 7 |\n"):
    return f"---\nname: {n}\ndescription: d\nmodel: sonnet\ntools: {tools}\n---\n\n{body}"


class SharedRuleTests(unittest.TestCase):
    """check_shared_rules: rule 7 and 'What blocks' have one owner; tools match rule 7."""

    def setUp(self):
        for attr, value in (("NO_BASH_AGENTS", ("doc-analyst",)), ("REVIEWER_AGENTS", ("doc-reviewer",)),
                             ("PROBE_AGENTS", ("doc-analyst",))):
            patch = mock.patch.object(fl, attr, value)
            patch.start()
            self.addCleanup(patch.stop)

    def errors(self, agents, skills=None, shared=SHARED):
        agents = {"_SHARED-PATTERNS": shared, **agents}
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {}, skills or {})
            for name, text in agents.items():
                (root / "agents" / f"{name}.md").write_text(text, encoding="utf-8")
            report = fl.Report(False)
            fl.check_shared_rules(root, report)
            return report.errors

    def good(self):
        return {"doc-writer": agent("doc-writer", f"Read, Bash, {KB}"), "doc-reviewer": agent("doc-reviewer", f"Read, Bash, {KB}", REVIEWER_BODY),
                "doc-analyst": agent("doc-analyst", f"Read, {KB}", "| KB unreachable | rule 7 |\n`probe_requests`\n")}

    def test_passing_case(self):
        self.assertEqual(self.errors(self.good()), [])

    def test_absent_shared_file_skips_checks(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": GOOD_AGENT.format(n="a")}, {})
            report = fl.Report(False)
            fl.check_shared_rules(root, report)
            self.assertEqual(report.errors, [])

    def test_cli_fallback_restated_in_agent(self):
        a = self.good()
        a["doc-writer"] = agent("doc-writer", f"Read, Bash, {KB}", "| KB unreachable | rule 7; run `python3 scripts/kb/search.py x` |\n")
        self.assertTrue(any("restates the rule 7 CLI fallback" in e for e in self.errors(a)))

    def test_cli_fallback_restated_in_skill(self):
        e = self.errors(self.good(), {"s": "---\nname: s\ndescription: d\n---\nrun python3 scripts/kb/search.py x\n"})
        self.assertTrue(any("skills" in x and "CLI fallback" in x for x in e))

    def test_three_branch_restated(self):
        a = self.good()
        a["doc-writer"] = agent("doc-writer", f"Read, Bash, {KB}", "KB unreachable (rule 7):\n- Neither works, stop.\n")
        self.assertTrue(any("Neither works" in e for e in self.errors(a)))

    def test_kb_unreachable_without_rule_7_pointer(self):
        a = self.good()
        a["doc-writer"] = agent("doc-writer", f"Read, Bash, {KB}", "| KB unreachable | stop and ask |\n")
        e = self.errors(a)
        self.assertTrue(any("must point to Never Invent 'rule 7'" in x for x in e))
        self.assertTrue(any("no 'KB unreachable' line pointing to rule 7" in x for x in e))

    def test_kb_agent_without_unreachable_row(self):
        a = self.good()
        a["doc-writer"] = agent("doc-writer", f"Read, Bash, {KB}", "nothing\n")
        self.assertTrue(any("no 'KB unreachable' line" in e for e in self.errors(a)))

    def test_still_blocking_and_blocking_when_header(self):
        s = {"s": "---\nname: s\ndescription: d\n---\n0.5 is Still Blocking\n| Status | Blocking when |\n"}
        e = self.errors(self.good(), s)
        self.assertTrue(any("'still blocking'" in x for x in e))
        self.assertTrue(any("'Blocking when'" in x for x in e))

    def test_blocking_status_list_needs_what_blocks(self):
        line = "Blocking: `ungrounded`, `fabricated-citation`, `stale`, `conflict` or `gate-failure`.\n"
        s = lambda t: {"s": "---\nname: s\ndescription: d\n---\n" + t}
        self.assertTrue(any("lists the blocking statuses" in x for x in self.errors(self.good(), s(line))))
        self.assertEqual(self.errors(self.good(), s(line.rstrip() + " (\"What blocks\")\n")), [])
        self.assertEqual(self.errors(self.good(), s('"status": "ungrounded|stale|fabricated-citation|conflict|gate-failure"\n')), [])

    def test_retired_unverified_field_names_fail(self):
        for old in ("areas_not_reviewed", "coverage_gaps"):
            a = self.good()
            a["doc-writer"] = agent("doc-writer", f"Read, Bash, {KB}", f"| KB unreachable | rule 7 |\n\"{old}\": []\n")
            self.assertTrue(any(f"retired field name `{old}`" in e for e in self.errors(a)), old)

    def test_retired_names_and_phrase_fail_in_shared_file_too(self):
        for bad in ("coverage_gaps", "areas_not_reviewed", "Coverage Gaps"):
            e = self.errors(self.good(), shared=SHARED + f"\n{bad}\n")
            self.assertTrue(any("retired" in x for x in e), bad)

    def test_retired_phrase_fails_in_a_skill(self):
        e = self.errors(self.good(), skills={"s": "---\nname: s\ndescription: reports coverage gaps\n---\n"})
        self.assertTrue(any("coverage gaps" in x for x in e))

    def test_shared_file_must_define_unverified(self):
        e = self.errors(self.good(), shared=SHARED.replace("Field `unverified`", "Field x"))
        self.assertTrue(any("does not define the field" in x for x in e))

    def test_prose_mention_is_not_the_contract_form(self):
        a = self.good()
        a["doc-reviewer"] = agent("doc-reviewer", f"Read, Bash, {KB}", "| KB unreachable | rule 7 |\nthe `unverified` list\n")
        self.assertTrue(any("lacks the `unverified` field" in e for e in self.errors(a)))

    def test_table_row_is_the_contract_form(self):
        a = self.good()
        a["doc-reviewer"] = agent("doc-reviewer", f"Read, Bash, {KB}", "| KB unreachable | rule 7 |\n| unverified | optional list |\n")
        self.assertEqual(self.errors(a), [])

    def test_listed_agent_without_file_fails_closed(self):
        for attr in ("REVIEWER_AGENTS", "PROBE_AGENTS"):
            with mock.patch.object(fl, attr, ("ghost-agent",)):
                e = self.errors(self.good())
            self.assertTrue(any("'ghost-agent' is listed" in x for x in e), attr)

    def test_probe_agent_must_name_probe_requests(self):
        a = self.good()
        a["doc-analyst"] = agent("doc-analyst", f"Read, {KB}")
        self.assertTrue(any("probe_requests" in e for e in self.errors(a)))

    def test_shared_file_must_define_probe_requests(self):
        e = self.errors(self.good(), shared=SHARED.replace("`probe_requests`", "x"))
        self.assertTrue(any("does not define `probe_requests`" in x for x in e))

    def test_reviewer_without_unverified_field_fails(self):
        a = self.good()
        a["doc-reviewer"] = agent("doc-reviewer", f"Read, Bash, {KB}")
        self.assertTrue(any("lacks the `unverified` field" in e for e in self.errors(a)))

    def test_no_bash_agent_listing_bash(self):
        a = self.good()
        a["doc-analyst"] = agent("doc-analyst", f"Read, Bash, {KB}")
        self.assertTrue(any("tools lists Bash" in e for e in self.errors(a)))

    def test_kb_agent_without_bash(self):
        a = self.good()
        a["doc-writer"] = agent("doc-writer", f"Read, {KB}")
        self.assertTrue(any("KB MCP tools but no Bash" in e for e in self.errors(a)))

    def test_rule_7_names_agent_without_file(self):
        a = self.good()
        del a["doc-reviewer"]
        self.assertTrue(any("'doc-reviewer' but agents/doc-reviewer.md does not exist" in e for e in self.errors(a)))

    def test_no_bash_constant_must_match_permissions_table(self):
        e = self.errors(self.good(), shared=SHARED.replace("Read, Grep, Glob |", "Read, Bash |"))
        self.assertTrue(any("NO_BASH_AGENTS lists 'doc-analyst'" in x for x in e))

    def test_earlier_table_row_does_not_mask_the_permissions_row(self):
        earlier = "| Role | Duty |\n|---|---|\n| `doc-analyst` | Steps 1-5 |\n\n"
        shared = SHARED.replace("## Common Tool Permissions", earlier + "## Common Tool Permissions")
        self.assertEqual(self.errors(self.good(), shared=shared), [])
        bad = shared.replace("Read, Grep, Glob |", "Read, Bash |")
        self.assertTrue(any("NO_BASH_AGENTS lists 'doc-analyst'" in e for e in self.errors(self.good(), shared=bad)))

    def test_row_after_the_permissions_section_does_not_count(self):
        shared = SHARED.replace("## Next", "## Next\n\n| `doc-analyst` | Read, Grep |\n").replace(
            "| Analysts (`doc-analyst`) | Read, Grep, Glob |", "| Analysts (`other`) | Read |")
        self.assertTrue(any("NO_BASH_AGENTS lists" in e for e in self.errors(self.good(), shared=shared)))

    def test_missing_permissions_section_fails_closed(self):
        shared = SHARED.replace("## Common Tool Permissions", "## Something else")
        self.assertTrue(any("'## Common Tool Permissions' not found" in e for e in self.errors(self.good(), shared=shared)))

    def test_blocking_when_matches_only_a_table_header_cell(self):
        s = lambda t: {"s": "---\nname: s\ndescription: d\n---\n" + t}
        for ok in ("A question is non-blocking when the work can continue.\n",
                   "| Status | Not blocking when x |\n", "Blocking when the build fails.\n"):
            self.assertEqual(self.errors(self.good(), s(ok)), [], ok)
        for bad in ("| Status | Blocking when |\n", "  | A | blocking WHEN | C |\n"):
            self.assertTrue(any("'Blocking when'" in e for e in self.errors(self.good(), s(bad))), bad)

    def test_neither_works_matches_only_the_bullet_form(self):
        s = lambda t: {"s": "---\nname: s\ndescription: d\n---\n" + t}
        self.assertEqual(self.errors(self.good(), s("If neither works, ask a human.\nNeither works well.\n")), [])
        for bad in ("- Neither works, stop.\n", "   * neither works: stop\n"):
            self.assertTrue(any("Neither works" in e for e in self.errors(self.good(), s(bad))), bad)

    def test_any_bash_row_in_permissions_section_fails(self):  # kills any() -> all() on the row check
        shared = SHARED.replace("| Analysts (`doc-analyst`) | Read, Grep, Glob |",
                                "| Analysts (`doc-analyst`) | Read, Grep, Glob |\n| Also (`doc-analyst`) | Read, Bash |")
        self.assertTrue(any("NO_BASH_AGENTS lists 'doc-analyst'" in e for e in self.errors(self.good(), shared=shared)))

    def test_status_list_threshold_is_exactly_three(self):  # kills >= 3 -> >= 4
        s = lambda t: {"s": "---\nname: s\ndescription: d\n---\n" + t}
        three = "Blocking: `ungrounded`, `stale`, `conflict` here.\n"
        two = "Blocking: `ungrounded`, `stale` here.\n"
        self.assertTrue(any("lists the blocking statuses" in e for e in self.errors(self.good(), s(three))))
        self.assertEqual(self.errors(self.good(), s(two)), [])

    def test_unblocked_is_not_a_blocking_word(self):
        line = "Continue with unblocked work: `ungrounded`, `fabricated-citation`, `stale`, `conflict`.\n"
        self.assertEqual(self.errors(self.good(), {"s": "---\nname: s\ndescription: d\n---\n" + line}), [])

    def test_loosened_restatement_patterns(self):
        s = lambda t: {"s": "---\nname: s\ndescription: d\n---\n" + t}
        for text, frag in (("run python scripts/kb/search.py x\n", "CLI fallback"),
                           ("run python3.12 scripts/kb/search.py x\n", None),
                           ("  - NEITHER  WORKS: stop\n", "Neither works"),
                           ("If the KB MCP is unreachable, stop\n", "'rule 7'")):
            e = self.errors(self.good(), s(text))
            if frag is None:
                self.assertEqual(e, [], text)  # python3.12 is not matched: only python / python3
            else:
                self.assertTrue(any(frag in x for x in e), text)

    def test_missing_rule_7(self):
        self.assertTrue(any("rule 7" in e for e in self.errors(self.good(), shared="# Shared\n")))


SLICE_INDEX = """| Id | Slice | Status | Rung |
|----|-------|--------|------|
| VS-001 | A | {s1} | - |
| VS-002 | B | {s2} | - |

```mermaid
graph LR
  VS001["A"] --> VS002["B"]
  classDef inprogress fill:#fff;
  classDef proposed fill:#eef;
  class VS001 {c1};
  class VS002 {c2};
```
"""


class SliceIndexTests(unittest.TestCase):
    def run_index(self, s1="In progress", s2="Analysed", c1="inprogress", c2="proposed", text=None):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            root = build(tmp / ".claude", {"a": GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
            (tmp / "docs" / "slices").mkdir(parents=True)
            (tmp / "docs" / "slices" / "INDEX.md").write_text(
                text if text is not None else SLICE_INDEX.format(s1=s1, s2=s2, c1=c1, c2=c2), encoding="utf-8")
            return fl.lint(root).errors

    def test_matching_classes_pass(self):
        self.assertEqual(self.run_index(), [])

    def test_status_change_without_class_change_fails(self):
        errs = self.run_index(s2="In progress")
        self.assertEqual(len(errs), 1)
        self.assertIn("VS-002", errs[0])
        self.assertIn("'inprogress'", errs[0])

    def test_ready_and_proposed_share_a_class(self):
        self.assertEqual(self.run_index(s2="Ready"), [])

    def test_unknown_status_fails(self):
        self.assertTrue(any("unknown Status" in e for e in self.run_index(s1="Started")))

    def test_slice_missing_from_graph_fails(self):
        text = SLICE_INDEX.format(s1="In progress", s2="Analysed", c1="inprogress", c2="proposed").replace(
            '  class VS002 proposed;\n', "").replace('VS002["B"]', "X")
        self.assertTrue(any("no node" in e for e in self.run_index(text=text)))

    def test_missing_class_line_fails(self):
        text = SLICE_INDEX.format(s1="In progress", s2="Analysed", c1="inprogress", c2="proposed").replace(
            "  class VS002 proposed;\n", "")
        self.assertTrue(any("found None" in e for e in self.run_index(text=text)))

    def test_grouped_class_line_is_read(self):
        text = SLICE_INDEX.format(s1="Analysed", s2="Analysed", c1="x", c2="x").replace(
            "  class VS001 x;\n  class VS002 x;\n", "  class VS001,VS002 proposed;\n")
        self.assertEqual(self.run_index(text=text), [])

    def base(self, **kw):
        return SLICE_INDEX.format(**{"s1": "In progress", "s2": "Analysed", "c1": "inprogress", "c2": "proposed", **kw})

    def test_header_is_case_insensitive(self):
        text = self.base().replace("| Id |", "| ID |").replace("| Status |", "| STATUS |")
        self.assertEqual(self.run_index(text=text), [])

    def test_missing_status_column_is_an_error(self):
        text = self.base().replace("| Status ", "| State ")
        self.assertTrue(any("no table header" in e for e in self.run_index(text=text)))

    def test_row_with_wrong_cell_count_is_an_error(self):
        text = self.base().replace("| VS-002 | B | Analysed | - |", "| VS-002 | B | x | Analysed | - |")
        self.assertTrue(any("5 cells" in e for e in self.run_index(text=text)))

    def test_node_openers_round_and_curly(self):
        text = self.base().replace('VS001["A"]', "VS001(A)").replace('VS002["B"]', "VS002{B}")
        self.assertEqual(self.run_index(text=text), [])

    def test_class_line_without_semicolon(self):
        text = self.base().replace("class VS001 inprogress;", "class VS001 inprogress")
        self.assertEqual(self.run_index(text=text), [])

    def test_triple_colon_shorthand(self):
        text = self.base().replace("  class VS001 inprogress;\n", "").replace('VS001["A"]', 'VS001["A"]:::inprogress')
        self.assertEqual(self.run_index(text=text), [])
        wrong = text.replace(":::inprogress", ":::proposed")
        self.assertTrue(any("found 'proposed'" in e for e in self.run_index(text=wrong)))

    def test_done_and_blocked_have_their_own_classes(self):
        self.assertEqual(self.run_index(s1="Done", s2="Blocked", c1="done", c2="blocked"), [])
        self.assertTrue(self.run_index(s1="Done", c1="inprogress"))

    def test_other_tables_with_slice_ids_are_not_status_rows(self):  # kills the table-end reset
        text = self.base() + "\n## Blockers\n\n| Slice | Record |\n|---|---|\n| VS-001 | TQ-001 |\n"
        self.assertEqual(self.run_index(text=text), [])

    def test_triple_colon_does_not_span_nodes(self):  # a label match must stay inside one node
        text = self.base(c2="x").replace("class VS002 x;\n", "").replace("class VS001 inprogress;", "class VS001 inprogress;").replace(
            '--> VS002["B"]', '--> VS002["B"]:::proposed')
        self.assertEqual(self.run_index(text=text), [])
        bad = text.replace(':::proposed', ':::inprogress')
        self.assertTrue(any("VS-002" in e and "found 'inprogress'" in e for e in self.run_index(text=bad)))
        self.assertFalse(any("VS-001" in e for e in self.run_index(text=bad)))

    def test_triple_colon_overrides_a_class_line(self):
        text = self.base().replace('--> VS002["B"]', '--> VS002["B"]:::inprogress')
        self.assertTrue(any("VS-002" in e for e in self.run_index(text=text)))

    def test_class_line_with_trailing_comment(self):
        text = self.base().replace("class VS001 inprogress;", "class VS001 inprogress; %% hand edited")
        self.assertEqual(self.run_index(text=text), [])
        self.assertEqual(self.run_index(text=self.base().replace("class VS001 inprogress;", "class VS001 inprogress %% c")), [])

    def test_triple_colon_after_round_and_curly_nodes(self):
        for opener, closer in (("(", ")"), ("{", "}")):
            text = self.base(c2="x").replace("class VS002 x;\n", "").replace('VS002["B"]', f"VS002{opener}B{closer}:::inprogress")
            self.assertTrue(any("VS-002" in e and "found 'inprogress'" in e for e in self.run_index(text=text)), opener)

    def test_no_index_file_is_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
            self.assertEqual(fl.lint(root).errors, [])


class PackSectionTests(unittest.TestCase):
    """Check 1 (OD-044): `## Pack: <id> (<tier>)` sections of SKILL-INDEX.md. Fixtures only, never the live index."""

    HEAD = "# Index\n\n## Other\n\n| Skill | Purpose | Used by |\n|---|---|---|\n| plain | x | y |\n\n"

    def pack_errors(self, pack_text, skills=("plain", "backend-dotnet")):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {}, {n: GOOD_SKILL.format(n=n) for n in skills})
            (root / "skills" / "SKILL-INDEX.md").write_text(self.HEAD + pack_text, encoding="utf-8")
            return fl.lint(root).errors

    @staticmethod
    def section(heading="## Pack: dotnet (backend)", *names):
        rows = "".join(f"| {n} | x | y |\n" for n in names)
        return f"{heading}\n\nPaths: `src/`. Verify: `make test`\n\n| Skill | Purpose | Used by |\n|-------|---------|---------|\n{rows}"

    def test_good_pack_section_passes(self):
        self.assertEqual(self.pack_errors(self.section("## Pack: dotnet (backend)", "backend-dotnet")), [])

    def test_backticked_names_and_a_second_pack_pass(self):
        text = self.section("## Pack: dotnet (backend)", "`backend-dotnet`") + "\n" + self.section("## Pack: angular (frontend)", "frontend-angular")
        self.assertEqual(self.pack_errors(text, ("plain", "backend-dotnet", "frontend-angular")), [])

    def test_skill_in_pack_section_without_the_suffix_is_an_error(self):
        errors = self.pack_errors(self.section("## Pack: dotnet (backend)", "backend-dotnet", "plain"))
        self.assertTrue(any("'plain'" in e and "does not end in '-dotnet'" in e for e in errors), errors)

    def test_suffixed_skill_missing_from_its_section_is_an_error(self):
        errors = self.pack_errors(self.section("## Pack: dotnet (backend)"), ("plain", "backend-dotnet"))
        self.assertTrue(any("'backend-dotnet'" in e and "not listed in the 'Pack: dotnet' section" in e for e in errors), errors)

    def test_suffixed_skill_listed_in_another_section_is_still_missing_from_its_pack(self):
        errors = self.pack_errors(self.section("## Pack: dotnet (backend)") + self.section("## Pack: angular (frontend)", "backend-dotnet"),
                                  ("backend-dotnet",))
        self.assertTrue(any("not listed in the 'Pack: dotnet' section" in e for e in errors), errors)
        self.assertTrue(any("does not end in '-angular'" in e for e in errors), errors)

    def test_malformed_headings_are_errors(self):
        for heading in ("## Pack: DotNet (backend)", "## Pack: dotnet", "## Pack: dotnet (data)", "## Pack: dotnet(backend)",
                        "## pack: dotnet (backend)", "## Pack: dot-net (backend)", "## Pack:  dotnet (backend)"):
            errors = self.pack_errors(self.section(heading, "backend-dotnet"))
            self.assertTrue(any("malformed pack heading" in e for e in errors), (heading, errors))

    def test_malformed_heading_ends_the_previous_section_and_its_table_is_not_read(self):
        text = self.section("## Pack: dotnet (backend)", "backend-dotnet") + self.section("## Pack: Angular (frontend)", "whatever")
        errors = self.pack_errors(text)
        self.assertEqual(sum("malformed pack heading" in e for e in errors), 1, errors)
        self.assertFalse(any("whatever" in e and "does not end" in e for e in errors), errors)

    def test_section_ends_at_the_next_heading(self):
        text = self.section("## Pack: dotnet (backend)", "backend-dotnet") + "\n## Later\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| plain | x | y |\n"
        self.assertEqual(self.pack_errors(text), [])

    def test_headings_that_merely_start_with_pack_are_not_pack_sections(self):
        text = (self.section("## Pack: dotnet (backend)", "backend-dotnet")
                + "\n## Packaging\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| plain | x | y |\n"
                + "\n## Package layout\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| plain | x | y |\n")
        self.assertEqual(self.pack_errors(text), [])

    def test_section_ends_at_a_deeper_heading_and_its_non_pack_row_is_not_read(self):
        text = (self.section("## Pack: dotnet (backend)", "backend-dotnet")
                + "\n### Notes\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| plain | x | y |\n")
        self.assertEqual(self.pack_errors(text), [])
        for level in ("#", "###", "####", "#####", "######"):
            text = (self.section("## Pack: dotnet (backend)", "backend-dotnet")
                    + f"\n{level} Notes\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| plain | x | y |\n")
            self.assertEqual(self.pack_errors(text), [], level)

    def test_pack_section_must_open_with_paths_and_verify(self):
        def errors_for(body):
            text = "## Pack: dotnet (backend)\n" + body + "| Skill | Purpose | Used by |\n|--|--|--|\n| backend-dotnet | x | y |\n"
            return [e for e in self.pack_errors(text) if "Paths:" in e]
        self.assertEqual(errors_for("\nPaths: `src/`. Verify: `make test`\n\n"), [])
        self.assertEqual(errors_for("Paths: `src/`. Verify: `make test`\n\n"), [])  # no blank line after the heading
        for body in ("\n", "\nSome intro text.\n\n", "\nPaths: `src/`.\n\n", "\nVerify: `make test`\n\n",
                     "\n Paths: `src/`. Verify: `make test`\n\n", "\npaths: `src/`. verify: `make test`\n\n"):
            errors = errors_for(body)
            self.assertEqual(len(errors), 1, (body, errors))
            self.assertIn("'dotnet'", errors[0])

    def test_pack_section_without_a_paths_line_is_an_error_at_the_end_of_the_file_and_before_a_heading(self):
        for text in ("## Pack: dotnet (backend)\n", "## Pack: dotnet (backend)\n\n\n", "## Pack: dotnet (backend)\n\n## Later\n"):
            errors = [e for e in self.pack_errors(text, ("plain",)) if "Paths:" in e]
            self.assertEqual(len(errors), 1, (text, errors))

    def test_each_pack_section_needs_its_own_paths_line(self):
        good = "## Pack: angular (frontend)\n\nPaths: `frontend/`. Verify: `npm test`\n\n"
        bad = "## Pack: dotnet (backend)\n\nbody\n\n"
        errors = [e for e in self.pack_errors(bad + good, ("plain",)) if "Paths:" in e]
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("'dotnet'", errors[0])
        errors = [e for e in self.pack_errors(good + bad, ("plain",)) if "Paths:" in e]
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("'dotnet'", errors[0])

    def test_index_without_pack_sections_is_unaffected(self):
        self.assertEqual(self.pack_errors("", ("plain",)), [])

    def test_pack_heading_typos_are_errors_at_any_level_and_spelling(self):
        for heading in ("## Packs: dotnet (backend)", "### Pack: angular (frontend)", "# Pack: dotnet (backend)", "## PACKS",
                        "## Pack", "##Pack: dotnet (backend)", "#### packs: dotnet (backend)", "## Pack - dotnet (backend)"):
            errors = self.pack_errors(self.section(heading, "backend-dotnet"))
            self.assertTrue(any("malformed pack heading" in e for e in errors), (heading, errors))

    def test_a_malformed_deeper_pack_heading_ends_the_section_and_its_table_is_not_read(self):
        text = self.section("## Pack: dotnet (backend)", "backend-dotnet") + "\n### Pack: angular (frontend)\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| whatever | x | y |\n"
        errors = self.pack_errors(text)
        self.assertEqual(sum("malformed pack heading" in e for e in errors), 1, errors)
        self.assertFalse(any("whatever" in e and "does not end" in e for e in errors), errors)

    def test_skill_for_a_known_pack_with_no_parsed_section_is_an_error(self):
        # `## Packs: dotnet (backend)` is not parsed, so the dotnet skill folder has no section: both errors appear.
        errors = self.pack_errors(self.section("## Packs: dotnet (backend)", "backend-dotnet"))
        self.assertTrue(any("malformed pack heading" in e for e in errors), errors)
        self.assertTrue(any("'backend-dotnet'" in e and "has no well-formed '## Pack: dotnet" in e for e in errors), errors)

    def test_index_with_no_pack_sections_and_a_pack_suffixed_skill_is_an_error(self):
        errors = self.pack_errors("", ("plain", "backend-dotnet", "frontend-angular"))
        self.assertTrue(any("'backend-dotnet'" in e and "no well-formed '## Pack: dotnet" in e for e in errors), errors)
        self.assertTrue(any("'frontend-angular'" in e and "no well-formed '## Pack: angular" in e for e in errors), errors)

    def test_only_the_pack_without_a_section_is_flagged_by_the_safety_net(self):
        text = self.section("## Pack: dotnet (backend)", "backend-dotnet")
        errors = self.pack_errors(text, ("plain", "backend-dotnet", "frontend-angular"))
        self.assertFalse(any("'backend-dotnet'" in e for e in errors), errors)
        self.assertTrue(any("'frontend-angular'" in e and "no well-formed '## Pack: angular" in e for e in errors), errors)

    def test_skill_without_a_known_pack_suffix_is_not_flagged_by_the_safety_net(self):
        text = "## More\n\n| Skill | Purpose | Used by |\n|--|--|--|\n| writing-things | x | y |\n"
        self.assertEqual(self.pack_errors(text, ("plain", "writing-things")), [])


class RetiredNameTests(unittest.TestCase):
    """Check 2: retired skill names (RETIRED_SKILLS) in agents/ and skills/."""

    def retired_errors(self, agent_body="", skill_body="", index_rows=None):
        agent_text = GOOD_AGENT.format(n="a") + agent_body
        skill_text = GOOD_SKILL.format(n="s-dotnet") + skill_body
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": agent_text}, {"s-dotnet": skill_text}, index_rows)
            return [e for e in fl.lint(root).errors if "retired skill name" in e]

    def test_backticked_hyphenated_name_is_an_error_naming_the_replacement(self):
        errors = self.retired_errors(agent_body="Load `creating-xunit-tests` first.\n")
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("'creating-xunit-tests'", errors[0])
        self.assertIn("'writing-unit-tests-dotnet'", errors[0])

    def test_retired_name_in_a_skill_file_is_an_error(self):
        self.assertEqual(len(self.retired_errors(skill_body="See `managing-state-with-signals`.\n")), 1)

    def test_retired_path_is_an_error_for_plain_and_hyphenated_names(self):
        for old, new in (("backend", "backend-dotnet"), ("frontend", "frontend-angular"), ("writing-angular-tests", "writing-component-tests-angular")):
            errors = self.retired_errors(agent_body=f"Read .claude/skills/{old}/SKILL.md before editing.\n")
            self.assertEqual(len(errors), 1, (old, errors))
            self.assertIn(f"use {new!r}", errors[0])

    def test_path_of_the_new_name_is_not_flagged(self):
        self.assertEqual(self.retired_errors(agent_body="Read .claude/skills/backend-dotnet/SKILL.md and `backend-dotnet`.\n"), [])

    def test_prose_and_backticked_plain_words_are_not_flagged(self):
        body = "The backend and the frontend share a database. CI job `backend` runs first; `frontend` and `database` too.\n"
        self.assertEqual(self.retired_errors(agent_body=body, skill_body=body), [])

    def test_plain_word_in_an_index_table_first_column_is_an_error(self):
        errors = self.retired_errors(index_rows=["s-dotnet", "backend", "`database`"])
        self.assertEqual(len(errors), 2, errors)
        self.assertTrue(any("'backend'" in e and "'backend-dotnet'" in e for e in errors), errors)

    def test_backticked_hyphenated_name_in_an_index_first_column_is_reported_once(self):
        self.assertEqual(len(self.retired_errors(index_rows=["s-dotnet", "`creating-cli-tools`"])), 1)

    def test_stray_backtick_earlier_on_the_line_does_not_hide_the_name(self):
        errors = self.retired_errors(agent_body="A stray ` tick, then `creating-xunit-tests` and ``writing-angular-tests``.\n")
        self.assertEqual(len(errors), 2, errors)

    def test_longer_name_containing_a_retired_name_is_not_flagged(self):
        self.assertEqual(self.retired_errors(agent_body="`creating-cli-tools-dotnet` and `my-creating-cli-tools`.\n"), [])

    def test_one_error_per_line_and_name(self):
        errors = self.retired_errors(agent_body="`creating-cli-tools` and `creating-cli-tools` and `writing-integration-tests`.\n")
        self.assertEqual(len(errors), 2, errors)

    def test_hyphenated_name_without_backticks_is_an_error(self):
        for body in ("Use creating-xunit-tests for tests.\n", "route -> creating-cli-tools\n", "(writing-angular-tests)\n",
                     "Run creating-cli-tools.\n", "skill: creating-dtos-and-validation, then more\n"):
            self.assertEqual(len(self.retired_errors(agent_body=body)), 1, body)

    def test_unbackticked_name_in_a_description_is_an_error(self):
        agent = GOOD_AGENT.format(n="a").replace("Does a thing", "Uses creating-xunit-tests when testing")
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": agent}, {"s-dotnet": GOOD_SKILL.format(n="s-dotnet")})
            errors = [e for e in fl.lint(root).errors if "retired skill name" in e]
        self.assertEqual(len(errors), 1, errors)

    def test_unbackticked_successor_and_embedded_names_are_not_flagged(self):
        body = "creating-cli-tools-dotnet, writing-angular-tests-v2, my-creating-cli-tools, creating-cli-tools_x, writing-integration-tests-dotnet.\n"
        self.assertEqual(self.retired_errors(agent_body=body), [])

    def test_stack_neutral_wording_is_exempt(self):
        for body in ("Load the chosen pack's backend skill.\n", "Use the pack's database skill.\n",
                     "Route to the database skill of the selected pack.\n", "Load the frontend skill of the chosen pack.\n",
                     "Use the BACKEND SKILL OF THE chosen pack.\n"):
            self.assertEqual(self.retired_errors(agent_body=body), [], body)

    def test_stack_neutral_exemption_is_narrow(self):
        for body in ("See the database skill.\n", "See the database skill. The pack's other skills apply.\n",
                     "Load the pack backend skill.\n", "Load the packs backend skill.\n", "Use the pack's skill, then the backend skill.\n",
                     "Load the backend skill of theirs.\n", "Load the backend skill off the pack.\n", "Load skill `backend` of the pack.\n",
                     "Load the pack's backend skill and the database skill.\n",
                     "The Pack's `backend` skill applies.\n", "Apply the database skill of the template for naming.\n",
                     "Use the backend skill of the framework.\n", "Load `backend` skill of the dotnet pack.\n"):
            errors = self.retired_errors(agent_body=body)
            self.assertEqual(len(errors), 1, (body, errors))
        # The " of the" tail must reach "pack" within three words: three is exempt, four is flagged.
        self.assertEqual(self.retired_errors(agent_body="the backend skill of the one two three pack.\n"), [])
        errors = self.retired_errors(agent_body="the backend skill of the one two three four pack.\n")
        self.assertEqual(len(errors), 1, errors)

    def test_plain_word_phrased_as_a_skill_reference_is_an_error(self):
        for body, old in (("Load the `backend` skill.\n", "backend"), ("Load the backend skill.\n", "backend"),
                          ("Load skill `database` first.\n", "database"), ("See the database skill.\n", "database"),
                          ("The Frontend Skill applies.\n", "frontend"), ("the `frontend` skill\n", "frontend"),
                          ("Use the BACKEND SKILL.\n", "backend")):
            errors = self.retired_errors(agent_body=body)
            self.assertEqual(len(errors), 1, (body, errors))
            self.assertIn(f"retired skill name {old!r}", errors[0])
            self.assertIn(f"use {fl.RETIRED_SKILLS[old]!r}", errors[0])

    def test_plain_word_skill_reference_in_a_skill_file_is_an_error(self):
        self.assertEqual(len(self.retired_errors(skill_body="// see the database skill\n")), 1)

    def test_plain_word_prose_and_successor_skill_names_are_not_flagged(self):
        body = ("Use the backend. The skills of the frontend and the database matter.\n"
                "CI job `backend` and job `frontend`; `backend-dotnet` skill and the database-dotnet skill.\n"
                "Read skill backend notes. my-backend skill. backend skills differ.\n")
        self.assertEqual(self.retired_errors(agent_body=body), [])

    def test_skills_path_with_or_without_the_claude_prefix_is_an_error(self):
        for body in ("Read skills/backend/SKILL.md\n", "Read .claude/skills/database/SKILL.md\n",
                     "see ../skills/writing-angular-tests/x.md\n", "claude-staging/skills/frontend/SKILL.md\n"):
            self.assertEqual(len(self.retired_errors(agent_body=body)), 1, body)

    def test_skills_path_of_a_new_or_unrelated_name_is_not_flagged(self):
        body = "skills/backend-dotnet/SKILL.md, myskills/backend/x, skills/backend.md, src/skills/other/\n"
        self.assertEqual(self.retired_errors(agent_body=body), [])

    def test_retired_name_in_an_agent_skills_frontmatter_list_is_an_error(self):
        for fm in ("skills:\n  - backend\n  - evaluating-usability\n", "skills:\n  - creating-xunit-tests\n",
                   "skills: [database, evaluating-usability]\n", "skills: frontend, evaluating-usability\n",
                   "skills:\n  - 'writing-angular-tests'\n"):
            agent = GOOD_AGENT.format(n="a").replace("tools: Read, Grep\n", "tools: Read, Grep\n" + fm)
            with tempfile.TemporaryDirectory() as tmp:
                root = build(Path(tmp) / ".claude", {"a": agent}, {"s-dotnet": GOOD_SKILL.format(n="s-dotnet")})
                errors = [e for e in fl.lint(root).errors if "retired skill name" in e]
            self.assertEqual(len(errors), 1, (fm, errors))

    def test_retired_name_in_a_skill_file_skills_frontmatter_is_an_error(self):
        skill = GOOD_SKILL.format(n="s-dotnet").replace("description: Does a thing\n", "description: Does a thing\nskills:\n  - backend\n")
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": GOOD_AGENT.format(n="a")}, {"s-dotnet": skill})
            errors = [e for e in fl.lint(root).errors if "retired skill name" in e]
        self.assertEqual(len(errors), 1, errors)

    def test_valid_skills_frontmatter_and_plain_word_outside_it_are_not_flagged(self):
        agent = GOOD_AGENT.format(n="a").replace("tools: Read, Grep\n", "tools: Read, Grep\nskills:\n  - backend-dotnet\n  - evaluating-usability\n")
        agent += "name: backend\n- backend\n"  # after the frontmatter: prose, not a skills list
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": agent}, {"s-dotnet": GOOD_SKILL.format(n="s-dotnet")})
            errors = [e for e in fl.lint(root).errors if "retired skill name" in e]
        self.assertEqual(errors, [])

    def test_every_retired_name_has_a_distinct_replacement_that_is_not_retired(self):
        self.assertEqual(len(fl.RETIRED_SKILLS), 13)
        self.assertEqual(len(set(fl.RETIRED_SKILLS.values())), 13)
        self.assertFalse(set(fl.RETIRED_SKILLS) & set(fl.RETIRED_SKILLS.values()))


ROOT_GUIDE = "# Guide\n\n## Multi-CLAUDE.md Map\n\n| File | Layer |\n|---|---|\n{rows}\n## Next\n"


def agent_with(extra: str) -> str:
    return GOOD_AGENT.format(n="a").replace("---\n\n#", extra + "---\n\n#", 1)


class RepoChecksBase(unittest.TestCase):
    """A throwaway repository: <tmp>/CLAUDE.md beside <tmp>/.claude/{agents,skills}."""

    def lint_repo(self, files: dict[str, str], agent: str | None = None, root_guide: str | None = None, strict=False):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            build(repo / ".claude", {"a": agent or GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
            if root_guide is not None:
                (repo / "CLAUDE.md").write_text(root_guide, encoding="utf-8")
            for rel, text in files.items():
                (repo / rel).parent.mkdir(parents=True, exist_ok=True)
                (repo / rel).write_text(text, encoding="utf-8")
            return fl.lint(repo / ".claude", strict)


class AgentSkillsTests(RepoChecksBase):
    def test_a_listed_skill_without_a_folder_is_an_error(self):
        r = self.lint_repo({}, agent_with("skills:\n  - s\n  - ghost\n"))
        self.assertEqual(len([e for e in r.errors if "ghost" in e]), 1, r.errors)
        self.assertFalse(any("'s'" in e for e in r.errors))

    def test_a_skill_folder_without_skill_md_is_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = build(Path(tmp) / ".claude", {"a": agent_with("skills: [s, hollow]\n")}, {"s": GOOD_SKILL.format(n="s")})
            (root / "skills" / "hollow").mkdir()
            errors = [e for e in fl.lint(root).errors if "hollow" in e and "does not exist" in e]
        self.assertEqual(len(errors), 1, errors)

    def test_existing_skills_in_list_and_string_forms_pass(self):
        for extra in ("skills:\n  - s\n", "skills: [s]\n", "skills: s\n"):
            with self.subTest(extra=extra):
                self.assertEqual(self.lint_repo({}, agent_with(extra)).errors, [])


class ClaudeMapTests(RepoChecksBase):
    def map_errors(self, files, rows, guide=ROOT_GUIDE):
        return [e for e in self.lint_repo(files, root_guide=guide.format(rows=rows)).errors if "Multi-CLAUDE.md Map" in e]

    def test_a_claude_md_missing_from_the_map_is_an_error(self):
        errors = self.map_errors({"src/CLAUDE.md": "x"}, "| `kb/CLAUDE.md` | kb |\n")
        self.assertTrue(any("src/CLAUDE.md is not listed" in e for e in errors), errors)

    def test_a_listed_file_that_does_not_exist_is_an_error(self):
        errors = self.map_errors({}, "| [`ghost/CLAUDE.md`](ghost/CLAUDE.md) | x |\n")
        self.assertTrue(any("ghost/CLAUDE.md but the file does not exist" in e for e in errors), errors)

    def test_a_complete_map_passes_with_links_and_several_files_in_one_cell(self):
        files = {"src/CLAUDE.md": "x", "kb/CLAUDE.md": "x", "q/CLAUDE.md": "x"}
        rows = "| [`src/CLAUDE.md`](src/CLAUDE.md) | a |\n| `kb/CLAUDE.md`, `q/CLAUDE.md` | b |\n"
        self.assertEqual(self.map_errors(files, rows), [])

    def test_a_file_named_only_in_a_later_column_does_not_count_as_listed(self):
        errors = self.map_errors({"src/CLAUDE.md": "x"}, "| note | `src/CLAUDE.md` |\n")
        self.assertTrue(any("src/CLAUDE.md is not listed" in e for e in errors), errors)

    def test_a_missing_map_section_is_an_error(self):
        r = self.lint_repo({}, root_guide="# Guide\n")
        self.assertTrue(any("no '## Multi-CLAUDE.md Map' section" in e for e in r.errors), r.errors)

    def test_claude_md_under_node_modules_and_worktrees_is_not_a_framework_file(self):
        files = {"node_modules/pkg/CLAUDE.md": "x", ".claude/worktrees/w/CLAUDE.md": "x"}
        self.assertEqual(self.map_errors(files, ""), [])

    def test_skipped_without_the_root_claude_md_as_in_the_hooks_partial_copy(self):
        r = self.lint_repo({"src/CLAUDE.md": "x"}, root_guide=None)
        self.assertEqual(r.errors, [])

    def test_untracked_files_in_a_git_checkout_count_and_caller_git_variables_are_ignored(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            env = {**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")}, **ISOLATED_GIT}
            subprocess.run(["git", "init", "-q", str(repo)], check=True, env=env)
            subprocess.run(["git", "-C", str(repo), "config", "core.excludesFile", os.devnull], check=True, env=env)
            build(repo / ".claude", {"a": GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
            (repo / "CLAUDE.md").write_text(ROOT_GUIDE.format(rows=""), encoding="utf-8")
            (repo / "new").mkdir()
            (repo / "new" / "CLAUDE.md").write_text("x", encoding="utf-8")
            (repo / ".gitignore").write_text("ignored/\n", encoding="utf-8")
            (repo / "ignored").mkdir()
            (repo / "ignored" / "CLAUDE.md").write_text("x", encoding="utf-8")
            with mock.patch.dict(os.environ, {"GIT_DIR": str(repo / "nowhere"), "GIT_INDEX_FILE": str(repo / "nowhere")}):
                errors = [e for e in fl.lint(repo / ".claude").errors if "Multi-CLAUDE.md Map" in e]
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("new/CLAUDE.md", errors[0])


class RepoFilesTests(unittest.TestCase):
    def test_a_git_checkout_without_a_git_binary_falls_back_to_the_walk(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as empty:
            repo = Path(tmp)
            (repo / ".git").mkdir()
            for rel in ("docs/a.md", "node_modules/p/CLAUDE.md", ".claude/agents/b.md"):
                (repo / rel).parent.mkdir(parents=True, exist_ok=True)
                (repo / rel).write_text("x\n", encoding="utf-8")
            with mock.patch.dict(os.environ, {"PATH": empty}):  # an empty directory: no `git` on the path
                found = fl.repo_files(repo)
        self.assertEqual(found, [".claude/agents/b.md", "docs/a.md"])


class PathCheckTests(RepoChecksBase):
    GUIDE = ROOT_GUIDE.format(rows="")

    def warnings(self, body, files=None, strict=False, doc="agent"):
        agent = GOOD_AGENT.format(n="a") + body if doc == "agent" else None
        files = dict(files or {"src/real.py": "x"})
        if doc == "claude":
            files["src/CLAUDE.md"] = body
        r = self.lint_repo(files, agent, ROOT_GUIDE.format(rows="| `src/CLAUDE.md` | x |\n" if doc == "claude" else ""), strict)
        return r, [w for w in r.warnings if "resolves to nothing" in w]

    def test_a_backticked_path_under_an_existing_top_level_folder_that_does_not_exist_is_a_warning(self):
        _, warns = self.warnings("See `src/missing.py` and `src/real.py`.\n")
        self.assertEqual(len(warns), 1, warns)
        self.assertIn("`src/missing.py`", warns[0])

    def test_the_warning_is_an_error_with_strict(self):
        r, _ = self.warnings("See `src/missing.py`.\n", strict=True)
        self.assertTrue(any("`src/missing.py` resolves to nothing" in e for e in r.errors))

    def test_existing_files_folders_anchors_and_line_suffixes_resolve(self):
        files = {"src/real.py": "x", "src/sub/readme.md": "x"}
        body = "`src/real.py`, `src/sub/`, `src/sub`, `src/real.py:12`, `src/sub/readme.md#heading`.\n"
        self.assertEqual(self.warnings(body, files)[1], [])

    def test_prose_placeholders_globs_urls_commands_and_unknown_top_level_names_are_not_checked(self):
        body = ("`and/or` `src/*.py` `src/<name>/x.py` `src/{{X}}/y.py` `https://example.com/src/x` `dotnet test src/missing` "
                "`unknown/x.py` `../src/x.py` `src/.../x` `NOPE`\n")
        self.assertEqual(self.warnings(body)[1], [])

    def test_fenced_code_is_not_read(self):
        self.assertEqual(self.warnings("```\nsee `src/missing.py`\n```\n")[1], [])

    def test_a_path_relative_to_the_citing_claude_md_resolves(self):
        files = {"src/CLAUDE.md": "", "src/app/x.ts": "x"}
        _, warns = self.warnings("Use `src/app/x.ts`.\n", files, doc="claude")
        self.assertEqual(warns, [])  # resolves from the repo root
        _, warns = self.warnings("Use `src/app/gone.ts`.\n", files, doc="claude")
        self.assertEqual(len(warns), 1, warns)

    def test_a_path_that_resolves_only_from_the_citing_folder_is_not_a_warning(self):
        files = {"frontend/CLAUDE.md": "Use `src/app/x.ts`.\n", "frontend/src/app/x.ts": "x", "src/other.py": "x"}
        guide = ROOT_GUIDE.format(rows="| `frontend/CLAUDE.md` | x |\n")
        r = self.lint_repo(files, root_guide=guide)
        self.assertEqual((r.errors, r.warnings), ([], []))
        files["frontend/CLAUDE.md"] = "Use `src/app/gone.ts`.\n"
        r = self.lint_repo(files, root_guide=guide)
        self.assertEqual(len([w for w in r.warnings if "`src/app/gone.ts`" in w]), 1, r.warnings)

    def test_skill_files_and_reference_files_are_scanned(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            root = build(repo / ".claude", {"a": GOOD_AGENT.format(n="a")}, {"s": GOOD_SKILL.format(n="s")})
            (repo / "CLAUDE.md").write_text(self.GUIDE, encoding="utf-8")
            (repo / "src").mkdir()
            (repo / "src" / "keep.py").write_text("x", encoding="utf-8")
            (root / "skills" / "s" / "reference").mkdir()
            (root / "skills" / "s" / "reference" / "r.md").write_text("`src/gone.py`\n", encoding="utf-8")
            (root / "skills" / "s" / "SKILL.md").write_text(GOOD_SKILL.format(n="s") + "`src/also-gone.py`\n", encoding="utf-8")
            warns = [w for w in fl.lint(root).warnings if "resolves to nothing" in w]
        self.assertEqual(len(warns), 2, warns)

    def test_an_allowlisted_path_and_what_is_below_it_pass(self):
        with mock.patch.object(fl, "PATH_ALLOWLIST", (("src/later", "created later"),)):
            warns = self.warnings("`src/later` `src/later/x.py` `src/laterally`\n")[1]
        self.assertEqual(len(warns), 1, warns)
        self.assertIn("`src/laterally`", warns[0])

    def test_an_ignored_top_level_folder_is_not_a_top_level_entry_so_results_match_ci(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            env = {**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")}, **ISOLATED_GIT}
            subprocess.run(["git", "init", "-q", str(repo)], check=True, env=env)
            subprocess.run(["git", "-C", str(repo), "config", "core.excludesFile", os.devnull], check=True, env=env)
            agent = GOOD_AGENT.format(n="a") + "`cache/missing.py`\n"
            root = build(repo / ".claude", {"a": agent}, {"s": GOOD_SKILL.format(n="s")})
            (repo / "CLAUDE.md").write_text(self.GUIDE, encoding="utf-8")
            (repo / ".gitignore").write_text("cache/\n", encoding="utf-8")
            (repo / "cache").mkdir()  # exists on this machine only: never in a clean checkout
            (repo / "cache" / "other.txt").write_text("x", encoding="utf-8")
            self.assertEqual([w for w in fl.lint(root).warnings if "resolves to nothing" in w], [])

    def test_skipped_without_the_root_claude_md_as_in_the_hooks_partial_copy(self):
        r = self.lint_repo({"src/real.py": "x"}, GOOD_AGENT.format(n="a") + "`src/missing.py`\n", root_guide=None)
        self.assertEqual((r.errors, r.warnings), ([], []))


if __name__ == "__main__":
    unittest.main()
