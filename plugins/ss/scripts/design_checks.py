#!/usr/bin/env python3
"""
The design rules a script can decide with no judgment, for /ss:design's rounds
(`skills/design/references/round.md` "The checks script" is the recipe). They run after the
design critic returned, so the critic never sees them.

The input is a style snapshot of a rendered page: a JSON list of the visible text elements in
document order, each with `tag`, `text`, `color`, `background` (the effective background, the
first opaque one up the tree), `fontSize` (px) and `fontWeight`, plus an optional `selector`.
`snippet` prints the browser script that takes it.

Rules:

  contrast      text under 4.5:1 against its background, or 3:1 for large text
                (24 px and up, or 18.66 px and up at weight 700 or more). WCAG 1.4.3.
  tiny-text     text under 12 px.
  heading-skip  a heading level skipped going down (h2 then h4). WCAG 1.3.1.
  drift         a painted color or font size missing from the tokens, when `--tokens` names
                a token file (CSS, JSON, Tailwind config or DESIGN.md): every hex or rgb()
                color and every px or rem size in it is a token.

Output, on stdout: {"findings": [...], "counts": {...}, "checked": N}, each finding with
`rule`, `severity`, `where`, `what` and `measured`. Exit 0 with findings; exit 2 on input
that cannot be read, with {"error": ...}.

Usage:
  python3 design_checks.py snippet
  python3 design_checks.py check SNAPSHOT.json [--tokens FILE]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

SNIPPET = r"""() => {
  const opaque = (c) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const b = getComputedStyle(n).backgroundColor;
      if (opaque(b)) return b;
    }
    return "rgb(255, 255, 255)";
  };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.currentNode; el; el = walker.nextNode()) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const heading = /^H[1-6]$/.test(el.tagName);
    if (!own && !heading) continue;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (s.visibility === "hidden" || s.display === "none" || r.width === 0 || r.height === 0) continue;
    out.push({
      tag: el.tagName.toLowerCase(),
      text: el.textContent.trim().slice(0, 80),
      color: s.color,
      background: bgOf(el),
      fontSize: parseFloat(s.fontSize),
      fontWeight: parseInt(s.fontWeight, 10) || 400,
      selector: el.id ? `#${el.id}` : el.tagName.toLowerCase() + (el.classList[0] ? `.${el.classList[0]}` : ""),
    });
  }
  return JSON.stringify(out);
}"""

HEX = re.compile(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b")
RGB = re.compile(r"rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)")
SIZE = re.compile(r"(?<![\w.-])(\d+(?:\.\d+)?)(px|rem)\b")

Color = tuple[float, float, float, float]


def parse_color(value: str) -> Color | None:
    """A CSS color as (r, g, b, alpha), or None when it is not hex or rgb()."""
    value = (value or "").strip()
    m = RGB.fullmatch(value)
    if m:
        a = m.group(4)
        alpha = 1.0 if a is None else (float(a[:-1]) / 100 if a.endswith("%") else float(a))
        return (float(m.group(1)), float(m.group(2)), float(m.group(3)), alpha)
    if HEX.fullmatch(value):
        h = value[1:]
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        alpha = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), alpha)
    return None


def blend(fg: Color, bg: Color) -> Color:
    """The color a translucent foreground paints over an opaque background."""
    a = fg[3]
    return (
        fg[0] * a + bg[0] * (1 - a),
        fg[1] * a + bg[1] * (1 - a),
        fg[2] * a + bg[2] * (1 - a),
        1.0,
    )


def luminance(c: Color) -> float:
    def channel(v: float) -> float:
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    return 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2])


def contrast(fg: Color, bg: Color) -> float:
    bg = blend(bg, (255, 255, 255, 1.0)) if bg[3] < 1 else bg
    fg = blend(fg, bg) if fg[3] < 1 else fg
    hi, lo = sorted((luminance(fg), luminance(bg)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def is_large(size: float, weight: int) -> bool:
    return size >= 24 or (size >= 18.66 and weight >= 700)


def key(c: Color) -> tuple[int, int, int, int]:
    return (round(c[0]), round(c[1]), round(c[2]), round(c[3] * 100))


def read_tokens(text: str) -> tuple[set[tuple[int, int, int, int]], set[float]]:
    """Every color and every size a token file names."""
    colors = set()
    for m in HEX.finditer(text):
        c = parse_color(m.group(0))
        if c:
            colors.add(key(c))
    for m in RGB.finditer(text):
        c = parse_color(m.group(0))
        if c:
            colors.add(key(c))
    sizes = {
        round(float(n) * (16 if unit == "rem" else 1), 2) for n, unit in SIZE.findall(text)
    }
    return colors, sizes


def where(el: dict) -> str:
    sel = el.get("selector") or el.get("tag") or "?"
    text = (el.get("text") or "").strip()
    return f'{sel} "{text[:40]}"' if text else sel


def check(snapshot: list[dict], tokens: str | None = None) -> dict:
    findings: list[dict] = []
    token_colors, token_sizes = read_tokens(tokens) if tokens is not None else (set(), set())
    drift_seen: set[str] = set()
    last_heading = 0

    for el in snapshot:
        if not isinstance(el, dict):
            continue
        tag = str(el.get("tag", "")).lower()
        size = float(el.get("fontSize") or 0)
        weight = int(el.get("fontWeight") or 400)
        fg = parse_color(str(el.get("color", "")))
        bg = parse_color(str(el.get("background", ""))) or (255, 255, 255, 1.0)

        if fg is not None and (el.get("text") or "").strip():
            ratio = contrast(fg, bg)
            need = 3.0 if is_large(size, weight) else 4.5
            if ratio < need:
                findings.append(
                    {
                        "rule": "contrast",
                        "severity": "High",
                        "where": where(el),
                        "what": f"text contrast {ratio:.2f}:1 is under {need}:1 (WCAG 1.4.3)",
                        "measured": {"ratio": round(ratio, 2), "color": el.get("color"), "background": el.get("background")},
                    }
                )

        if size and size < 12 and (el.get("text") or "").strip():
            findings.append(
                {
                    "rule": "tiny-text",
                    "severity": "Medium",
                    "where": where(el),
                    "what": f"text at {size:g} px is under 12 px",
                    "measured": {"fontSize": size},
                }
            )

        m = re.fullmatch(r"h([1-6])", tag)
        if m:
            level = int(m.group(1))
            if last_heading and level > last_heading + 1:
                findings.append(
                    {
                        "rule": "heading-skip",
                        "severity": "Medium",
                        "where": where(el),
                        "what": f"h{last_heading} is followed by h{level}, skipping a level (WCAG 1.3.1)",
                        "measured": {"from": last_heading, "to": level},
                    }
                )
            last_heading = level

        if tokens is not None:
            for label, value in (("color", el.get("color")), ("background", el.get("background"))):
                c = parse_color(str(value or ""))
                if c is None or c[3] == 0 or not token_colors:
                    continue
                if key(c) not in token_colors and f"c:{key(c)}" not in drift_seen:
                    drift_seen.add(f"c:{key(c)}")
                    findings.append(
                        {
                            "rule": "drift",
                            "severity": "Medium",
                            "where": where(el),
                            "what": f"{label} {value} is not a token",
                            "measured": {label: value},
                        }
                    )
            if size and token_sizes and round(size, 2) not in token_sizes and f"s:{size}" not in drift_seen:
                drift_seen.add(f"s:{size}")
                findings.append(
                    {
                        "rule": "drift",
                        "severity": "Medium",
                        "where": where(el),
                        "what": f"font size {size:g} px is not a token",
                        "measured": {"fontSize": size},
                    }
                )

    counts: dict[str, int] = {}
    for f in findings:
        counts[f["rule"]] = counts.get(f["rule"], 0) + 1
    return {"findings": findings, "counts": counts, "checked": len(snapshot)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("snippet", help="print the browser script that takes the snapshot")
    c = sub.add_parser("check", help="run the rules on a snapshot")
    c.add_argument("snapshot", type=Path)
    c.add_argument("--tokens", type=Path)
    args = parser.parse_args(argv)

    if args.cmd == "snippet":
        print(SNIPPET)
        return 0
    try:
        snapshot = json.loads(args.snapshot.read_text())
        if isinstance(snapshot, str):  # the snippet returns a JSON string
            snapshot = json.loads(snapshot)
        if not isinstance(snapshot, list):
            raise ValueError("the snapshot is not a JSON list")
        tokens = args.tokens.read_text() if args.tokens else None
    except (OSError, ValueError) as e:
        print(json.dumps({"error": str(e)}))
        return 2
    print(json.dumps(check(snapshot, tokens), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
