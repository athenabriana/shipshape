"""Tests for design_checks.py: the rules a script decides after the critic."""

import json
import tempfile
import unittest
from pathlib import Path

import design_checks as dc


def el(**kw):
    base = {
        "tag": "p",
        "text": "Hello",
        "color": "rgb(26, 29, 33)",
        "background": "rgb(255, 255, 255)",
        "fontSize": 16,
        "fontWeight": 400,
    }
    base.update(kw)
    return base


def rules(result):
    return [f["rule"] for f in result["findings"]]


class ContrastTest(unittest.TestCase):
    def test_dark_on_white_passes(self):
        self.assertEqual(rules(dc.check([el()])), [])

    def test_light_grey_on_white_fails(self):
        r = dc.check([el(color="#AAAAAA")])
        self.assertEqual(rules(r), ["contrast"])
        self.assertLess(r["findings"][0]["measured"]["ratio"], 4.5)

    def test_large_text_needs_only_three(self):
        grey = "#949494"  # about 3.03:1 on white
        self.assertEqual(rules(dc.check([el(color=grey, fontSize=24)])), [])
        self.assertEqual(rules(dc.check([el(color=grey, fontSize=19, fontWeight=700)])), [])
        self.assertEqual(rules(dc.check([el(color=grey, fontSize=19)])), ["contrast"])

    def test_translucent_text_is_blended_first(self):
        self.assertEqual(rules(dc.check([el(color="rgba(0, 0, 0, 0.3)")])), ["contrast"])

    def test_known_ratio(self):
        black, white = dc.parse_color("#000"), dc.parse_color("#fff")
        self.assertAlmostEqual(dc.contrast(black, white), 21.0, places=1)


class TinyTextAndHeadingsTest(unittest.TestCase):
    def test_tiny_text(self):
        self.assertEqual(rules(dc.check([el(fontSize=11)])), ["tiny-text"])
        self.assertEqual(rules(dc.check([el(fontSize=12)])), [])

    def test_heading_skip(self):
        snap = [el(tag="h1"), el(tag="h2"), el(tag="h4"), el(tag="h2"), el(tag="h3")]
        r = dc.check(snap)
        self.assertEqual(rules(r), ["heading-skip"])
        self.assertEqual(r["findings"][0]["measured"], {"from": 2, "to": 4})

    def test_going_up_is_fine(self):
        self.assertEqual(rules(dc.check([el(tag="h3"), el(tag="h1")])), [])


class DriftTest(unittest.TestCase):
    tokens = """
    | surface | `#FFFFFF` |
    | text    | `#1A1D21` |
    --font-body: 1rem; --font-small: 14px;
    """

    def test_on_tokens_is_quiet(self):
        self.assertEqual(rules(dc.check([el(), el(fontSize=14)], self.tokens)), [])

    def test_off_token_color_and_size(self):
        r = dc.check([el(color="rgb(20, 20, 20)", fontSize=15)], self.tokens)
        self.assertEqual(sorted(rules(r)), ["drift", "drift"])

    def test_each_value_reported_once(self):
        snap = [el(color="#141414"), el(color="#141414")]
        self.assertEqual(rules(dc.check(snap, self.tokens)), ["drift"])

    def test_no_tokens_no_drift(self):
        self.assertEqual(rules(dc.check([el(color="#141414")])), [])


class SkippedTest(unittest.TestCase):
    def test_background_image_is_skipped_not_judged(self):
        r = dc.check([el(color="#EEEEEE", background="image")])
        self.assertEqual(rules(r), [])
        self.assertIn("background image", r["skipped"][0]["why"])

    def test_translucent_and_unreadable_backgrounds_are_skipped(self):
        r = dc.check([el(background="translucent"), el(color="oklch(0.5 0.1 200)")])
        self.assertEqual(rules(r), [])
        self.assertEqual(len(r["skipped"]), 2)

    def test_a_field_that_is_not_a_number_is_skipped(self):
        r = dc.check([el(fontSize="16px")])
        self.assertEqual(r["skipped"][0]["why"], "fontSize, fontWeight or opacity is not a number")

    def test_opacity_fades_the_text(self):
        self.assertEqual(rules(dc.check([el(color="#333333", opacity=0.3)])), ["contrast"])


class TokenReadingTest(unittest.TestCase):
    def test_sizes_count_only_on_type_lines(self):
        _, sizes = dc.read_tokens("--space-6: 24px;\n--font-xl: 20px;")
        self.assertEqual(sizes, {20.0})

    def test_a_hex_selector_is_not_a_color(self):
        colors, _ = dc.read_tokens("#add { color: #112233; }")
        self.assertEqual(colors, {(17, 34, 51, 100)})


class CliTest(unittest.TestCase):
    def test_snippet_prints_the_browser_script(self):
        import contextlib
        import io

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(dc.main(["snippet"]), 0)
        self.assertIn("getComputedStyle", out.getvalue())
        self.assertIn("opacity", out.getvalue())

    def run_check(self, snap_items, contract, *extra):
        import contextlib
        import io

        with tempfile.TemporaryDirectory() as d:
            snap, design = Path(d) / "s.json", Path(d) / "DESIGN.md"
            snap.write_text(json.dumps(snap_items))
            design.write_text(contract)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                dc.main(["check", str(snap), "--tokens", str(design), *extra])
            return json.loads(out.getvalue())["findings"]

    contract = """# Design
text `#1A1D21`, surface `#FFFFFF`, body font 16px

## Surface: admin
dense text `#0A0A0A`

## Spacing
gap 8px
"""

    def test_a_surface_section_counts_on_its_own_surface(self):
        self.assertEqual(self.run_check([el(color="#0A0A0A")], self.contract, "--surface", "Admin"), [])

    def test_a_surface_section_is_not_a_token_elsewhere(self):
        findings = self.run_check([el(color="#0A0A0A")], self.contract)
        self.assertEqual([f["rule"] for f in findings], ["drift"])

    def test_sections_after_a_surface_are_base_again(self):
        self.assertIn("gap 8px", dc.for_surface(self.contract, None))
        self.assertNotIn("#0A0A0A", dc.for_surface(self.contract, "marketing"))

    def test_check_reads_a_snapshot_string(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "s.json"
            p.write_text(json.dumps(json.dumps([el(color="#BBBBBB")])))
            self.assertEqual(dc.main(["check", str(p)]), 0)

    def test_bad_input_exits_two(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "s.json"
            p.write_text("{}")
            self.assertEqual(dc.main(["check", str(p)]), 2)


if __name__ == "__main__":
    unittest.main()
