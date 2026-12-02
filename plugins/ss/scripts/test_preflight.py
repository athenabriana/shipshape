#!/usr/bin/env python3
"""
Unit tests for preflight.py's `standard_fronts`: which diff fronts a standard review runs,
decided from the changed-file list and the UI probe.

Usage:
  python3 -m unittest discover -s plugins/ss/scripts -p 'test_*.py' -v
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from preflight import standard_fronts, ui_file  # noqa: E402

NO_UI = {"hit": False, "markers": []}


class UiFile(unittest.TestCase):
    def test_components_and_styles_are_ui(self):
        for path in ("src/App.tsx", "web/site.css", "src/components/menu.ts", "res/layout/main.xml"):
            self.assertTrue(ui_file(path), path)

    def test_backend_and_mail_are_not(self):
        for path in ("api/views/user.py", "emails/welcome.html", "README.md", "src/tokens/x.ts"):
            self.assertFalse(ui_file(path), path)


class StandardFronts(unittest.TestCase):
    def test_backend_only_diff_skips_a11y_design_and_edges(self):
        fronts = standard_fronts(["api/user.py", "api/test_user.py"], NO_UI, guide=False)
        self.assertTrue(fronts["correctness"]["run"])
        self.assertTrue(fronts["quality"]["run"])
        for name in ("a11y", "design", "edges", "rules"):
            self.assertFalse(fronts[name]["run"], name)
        self.assertEqual(fronts["a11y"]["reason"], "no UI file changed")

    def test_ui_file_with_ui_hunks_runs_a11y_and_design(self):
        ui = {"hit": True, "markers": ["markup"]}
        fronts = standard_fronts(["src/Button.tsx"], ui, guide=False)
        self.assertTrue(fronts["a11y"]["run"])
        self.assertTrue(fronts["design"]["run"])

    def test_ui_file_without_ui_hunks_skips(self):
        fronts = standard_fronts(["src/Button.tsx"], NO_UI, guide=False)
        self.assertFalse(fronts["a11y"]["run"])

    def test_script_that_builds_markup_counts(self):
        ui = {"hit": True, "markers": ["markup"]}
        fronts = standard_fronts(["lib/dialog.js"], ui, guide=False)
        self.assertTrue(fronts["a11y"]["run"])

    def test_weak_marker_outside_ui_file_skips(self):
        ui = {"hit": True, "markers": ["style"]}
        fronts = standard_fronts(["scripts/report.py"], ui, guide=False)
        self.assertFalse(fronts["design"]["run"])

    def test_lockfile_only_diff_skips_correctness_and_quality(self):
        fronts = standard_fronts(["bun.lock", "web/package-lock.json"], NO_UI, guide=False)
        self.assertFalse(fronts["correctness"]["run"])
        self.assertFalse(fronts["quality"]["run"])

    def test_rules_runs_on_guide_or_facts_file(self):
        self.assertTrue(standard_fronts(["a.py"], NO_UI, guide=True)["rules"]["run"])
        self.assertTrue(standard_fronts(["CLAUDE.md"], NO_UI, guide=False)["rules"]["run"])

    def test_empty_diff_runs_nothing(self):
        fronts = standard_fronts([], NO_UI, guide=True)
        self.assertFalse(any(f["run"] for f in fronts.values()))


if __name__ == "__main__":
    unittest.main()
