#!/usr/bin/env python3
"""
Unit tests for preflight.py's `standard_fronts`: which diff fronts a standard review runs,
decided from the changed-file list and the UI probe.

Usage:
  python3 -m unittest discover -s plugins/ss/scripts -p 'test_*.py' -v
"""

from __future__ import annotations

import ast
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from preflight import (  # noqa: E402
    ANDROID_LAYOUT,
    NOT_UI,
    UI_DIR_SCRIPT,
    UI_EXT,
    standard_fronts,
    ui_file,
)

MERGE_GATE = Path(__file__).resolve().parents[3] / "apps" / "companion" / "scripts" / "merge_gate.py"
NO_UI = {"hit": False, "markers": [], "files": {}}


def marked(**files: list[str]) -> dict:
    return {"hit": bool(files), "markers": sorted({m for v in files.values() for m in v}), "files": files}


def merge_gate_patterns() -> dict:
    """The UI-path regexes as merge_gate.py writes them, read without importing it."""
    tree = ast.parse(MERGE_GATE.read_text(encoding="utf-8"))
    found = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id
            call = node.value
            if name in ("UI_EXT", "UI_DIR_SCRIPT", "ANDROID_LAYOUT", "NOT_UI") and isinstance(call, ast.Call):
                found[name] = ast.literal_eval(call.args[0])
    return found


class UiFile(unittest.TestCase):
    def test_components_and_styles_are_ui(self):
        for path in ("src/App.tsx", "web/site.css", "src/components/menu.ts", "res/layout/main.xml"):
            self.assertTrue(ui_file(path), path)

    def test_backend_and_mail_are_not(self):
        for path in ("api/views/user.py", "emails/welcome.html", "README.md", "src/tokens/x.ts"):
            self.assertFalse(ui_file(path), path)

    def test_same_rule_as_merge_gate(self):
        theirs = merge_gate_patterns()
        ours = {"UI_EXT": UI_EXT, "UI_DIR_SCRIPT": UI_DIR_SCRIPT, "ANDROID_LAYOUT": ANDROID_LAYOUT, "NOT_UI": NOT_UI}
        for name, pattern in ours.items():
            self.assertEqual(pattern.pattern, theirs[name], name)


class StandardFronts(unittest.TestCase):
    def test_backend_only_diff_skips_a11y_design_and_edges(self):
        fronts = standard_fronts(["api/user.py", "api/test_user.py"], NO_UI, guide=False)
        self.assertTrue(fronts["correctness"]["run"])
        self.assertTrue(fronts["quality"]["run"])
        for name in ("a11y", "design", "edges", "rules"):
            self.assertFalse(fronts[name]["run"], name)
        self.assertEqual(fronts["a11y"]["reason"], "no UI file changed")

    def test_ui_file_with_ui_hunks_runs_a11y_and_design(self):
        fronts = standard_fronts(["src/Button.tsx"], marked(**{"src/Button.tsx": ["markup"]}), guide=False)
        self.assertTrue(fronts["a11y"]["run"])
        self.assertTrue(fronts["design"]["run"])

    def test_style_file_runs_with_no_marker(self):
        fronts = standard_fronts(["web/site.css"], NO_UI, guide=False)
        self.assertTrue(fronts["a11y"]["run"])

    def test_component_without_ui_hunks_skips_with_true_reason(self):
        fronts = standard_fronts(["src/Button.tsx"], NO_UI, guide=False)
        self.assertFalse(fronts["a11y"]["run"])
        self.assertIn("none of their hunks touch UI", fronts["a11y"]["reason"])

    def test_script_that_builds_markup_counts(self):
        fronts = standard_fronts(["lib/dialog.js"], marked(**{"lib/dialog.js": ["markup"]}), guide=False)
        self.assertTrue(fronts["a11y"]["run"])

    def test_weak_marker_outside_ui_file_skips(self):
        for markers in (["style"], ["semantics"]):
            fronts = standard_fronts(["scripts/report.py"], marked(**{"scripts/report.py": markers}), guide=False)
            self.assertFalse(fronts["design"]["run"], markers)

    def test_marker_in_another_file_does_not_wake_a_quiet_component(self):
        ui = marked(**{"scripts/report.py": ["style"]})
        fronts = standard_fronts(["scripts/report.py", "src/Button.tsx"], ui, guide=False)
        self.assertFalse(fronts["a11y"]["run"])

    def test_markup_elsewhere_runs_beside_a_quiet_component(self):
        ui = marked(**{"lib/dialog.js": ["markup"]})
        fronts = standard_fronts(["src/Button.tsx", "lib/dialog.js"], ui, guide=False)
        self.assertTrue(fronts["a11y"]["run"])
        self.assertIn("outside a UI file", fronts["a11y"]["reason"])

    def test_lockfile_diff_still_gets_correctness(self):
        fronts = standard_fronts(["bun.lock"], NO_UI, guide=False)
        self.assertTrue(fronts["correctness"]["run"])

    def test_rules_runs_on_guide_or_facts_file(self):
        self.assertTrue(standard_fronts(["a.py"], NO_UI, guide=True)["rules"]["run"])
        self.assertTrue(standard_fronts(["CLAUDE.md"], NO_UI, guide=False)["rules"]["run"])

    def test_empty_diff_runs_nothing(self):
        fronts = standard_fronts([], NO_UI, guide=True)
        self.assertFalse(any(f["run"] for f in fronts.values()))

    def test_unread_file_list_is_none(self):
        self.assertIsNone(standard_fronts(None, NO_UI, guide=False))


if __name__ == "__main__":
    unittest.main()
