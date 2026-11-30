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


class CliTest(unittest.TestCase):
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
