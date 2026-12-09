#!/usr/bin/env python3
"""
One call for the probes a run does before it decides anything: the branch and its
diff range, whether the tree is dirty, whether `gh` is authenticated, the PR for this
branch and its check buckets, whether the repo has a `CODE_REVIEW_GUIDE.md`, and
whether the diff's hunks contain UI, and which diff fronts a standard review runs.

Consumed by /ss:ship (Prerequisites) and by /ss:review (the availability probe in
`skills/review/references/fronts.md`), which read this one payload instead of
probing again.

The diff range is `<merge_base>...HEAD`, resolved once here so every reader shares it.

Usage:
  python3 preflight.py
  python3 preflight.py --repo /path/to/repo --base develop
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from shutil import which

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gather_context import resolve_merge_base  # noqa: E402
from inspect_pr_checks import parse_available_fields  # noqa: E402

MAX_UI_EXAMPLES = 8

# Docs and prose never count as UI: a markdown file that writes `background:` or quotes a
# tag would otherwise flag a docs-only PR as a UI change. `.mdx` stays in, because it
# renders components.
DOC_SUFFIXES = (".md", ".markdown", ".rst", ".txt", ".adoc")

# The elements an accessibility review is actually about. Used to tell a tag from a
# prose placeholder: `<merge_base>` and `<div>` are the same shape, and a repo of
# documentation is full of the first kind, so a bare name only counts when it is one
# of these. A tag carrying an attribute, a slash or a capital needs no list.
A11Y_ELEMENTS = (
    "a|abbr|article|aside|audio|button|canvas|dialog|details|summary|div|fieldset|"
    "figure|figcaption|footer|form|h[1-6]|header|iframe|img|input|label|legend|li|"
    "main|nav|ol|optgroup|option|p|picture|progress|section|select|span|svg|table|"
    "tbody|td|textarea|tfoot|th|thead|tr|ul|video"
)

# What makes a hunk a UI change is what the hunk contains, never the file's extension:
# a `.tsx` whose diff only moves handler bodies leaves the markup as it was.
UI_MARKERS = (
    (
        "markup",
        re.compile(
            r"</[A-Za-z]"  # a closing tag
            r"|<[A-Za-z][\w.-]*(?:\s+[\w:@.-]+\s*=|\s*/>)"  # an attribute, or self-closing
            r"|<[A-Z][\w.]*[\s/>]"  # a JSX component
            rf"|<(?:{A11Y_ELEMENTS})[\s/>]"  # a semantic element, written bare
            r"|createElement|innerHTML|dangerouslySetInnerHTML"
        ),
    ),
    (
        # Server-side and non-JSX templates: the markup is HTML but the interpolation
        # is what identifies the file as a rendered surface. `${{ }}` is excluded
        # because that is a GitHub Actions expression, not a template.
        "template",
        re.compile(
            r"(?<!\$)\{\{[^}]*\}\}|\{%[^%]*%\}|<%=?|\{#(?:if|each|await)\b|"
            r"\bv-html\b|\bv-if\b|\*ngIf\b|th:(?:text|if)\b|@html\b"
        ),
    ),
    ("semantics", re.compile(r"\brole=|\baria-[\w-]+|\balt=|\blabel=|\btabIndex|\bautoFocus|\.focus\(")),
    ("interaction", re.compile(r"\bon(?:Click|KeyDown|KeyUp|KeyPress|Focus|Blur|Pointer\w+)\b")),
    ("style", re.compile(r"\boutline\s*:|:focus|\bcolor\s*:|\bbackground(?:-color)?\s*:|display\s*:\s*none")),
)


def run(cmd: list[str], cwd: str | None = None) -> tuple[int, str, str]:
    # The encoding is named because `text=True` decodes in the locale codec, which is
    # cp1252 on Windows: one accented character in a filename, a PR title or a hunk
    # would raise before this script prints anything at all.
    p = subprocess.run(
        cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace"
    )
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def run_ok(cmd: list[str], cwd: str | None = None) -> str | None:
    code, out, _ = run(cmd, cwd=cwd)
    return out if code == 0 else None


def load_json(raw: str | None):
    if not raw:
        return None
    try:
        return json.loads(raw)
    except ValueError:
        return None


def probe_pr(cwd: str) -> dict | None:
    """The **open** PR for this branch, or None.

    `gh pr view` answers with the branch's most recent PR whatever its state, and a
    non-null `pr` is read downstream as the run's destination, so a merged or closed one
    would send the landing back to a PR nobody can push to. `state` is what filters it.
    """
    pr = load_json(
        run_ok(
            ["gh", "pr", "view", "--json", "number,url,title,baseRefName,state,isDraft,mergeable"],
            cwd=cwd,
        )
    )
    if not pr or (pr.get("state") or "").upper() != "OPEN":
        return None
    return pr


# The buckets this names one by one. Anything `gh` starts emitting outside the set lands
# in `other` rather than nowhere: a check the reader never sees is worse than one it
# cannot classify.
NAMED_BUCKETS = ("fail", "pending", "cancel", "pass", "skipping")

# Every key the available shape carries, so the unavailable one can carry them too.
EMPTY_CHECKS = {
    "total": 0,
    "failing": [],
    "pending": [],
    "cancelled": [],
    "passing": 0,
    "skipping": 0,
    "other": {},
}


CHECK_FIELDS = ("name", "state", "bucket", "link")


def probe_checks(cwd: str, number: int) -> dict:
    """Bucket the PR's checks. `gh pr checks` exits non-zero while any check is red."""
    code, out, err = run(
        ["gh", "pr", "checks", str(number), "--json", ",".join(CHECK_FIELDS)], cwd=cwd
    )
    rows = load_json(out)
    if rows is None:
        # A `gh` that does not offer one of those fields rejects the whole request and
        # names the ones it has, so asking again with the intersection is what keeps the
        # buckets from vanishing over a version skew. `inspect_pr_checks.py` reads the
        # same message, which is why its parser is imported instead of rewritten here.
        usable = [f for f in CHECK_FIELDS if f in parse_available_fields(f"{err}\n{out}")]
        if usable:
            code, out, err = run(
                ["gh", "pr", "checks", str(number), "--json", ",".join(usable)], cwd=cwd
            )
            rows = load_json(out)
    if rows is None:
        # Same keys as the available shape. A reader that goes straight for `failing`
        # gets an empty list instead of nothing at all, and `available` is still the
        # one field that says whether any of it was measured.
        return {"available": False, "exit_code": code, **EMPTY_CHECKS}

    buckets: dict[str, list[dict]] = {}
    for row in rows:
        buckets.setdefault(row.get("bucket") or "unknown", []).append(
            {"name": row.get("name"), "state": row.get("state"), "link": row.get("link")}
        )
    return {
        "available": True,
        "exit_code": code,
        "total": len(rows),
        "failing": buckets.get("fail", []),
        "pending": buckets.get("pending", []),
        # A cancelled check is not a pass and not a failure. It is named because a PR
        # whose one gate was cancelled reads as "nothing failing" otherwise.
        "cancelled": buckets.get("cancel", []),
        "passing": len(buckets.get("pass", [])),
        "skipping": len(buckets.get("skipping", [])),
        "other": {
            name: rows_ for name, rows_ in buckets.items() if name not in NAMED_BUCKETS
        },
    }


def is_doc(path: str) -> bool:
    """Prose files: their text can say `background:` or `<div>` without being a UI change."""
    return path.lower().endswith(DOC_SUFFIXES)


def probe_ui(cwd: str, diff_range: str) -> dict:
    diff = run_ok(["git", "-c", "core.quotePath=false", "diff", diff_range, "-U0"], cwd=cwd) or ""
    hits: dict[str, list[str]] = {}
    by_file: dict[str, set[str]] = {}
    current = "?"
    skip = False
    for line in diff.splitlines():
        if line.startswith("diff --git "):
            # Read the path here rather than from `+++`, which is `/dev/null` for a deleted
            # file: a removed README would otherwise be scanned as if it were markup.
            # quotePath=false keeps non-ASCII names bare; a name with a quote, tab or
            # newline is still C-quoted, so drop the closing quote before the suffix test.
            current = line.rsplit(" b/", 1)[-1].rstrip('"')
            skip = is_doc(current)
            continue
        if line.startswith("+++ "):
            if line.startswith("+++ b/"):
                current = line[6:]
                skip = is_doc(current)
            continue
        if skip or line.startswith(("+++", "---", "@@", "index ")):
            continue
        if not line.startswith(("+", "-")):
            continue
        body = line[1:]
        for name, pattern in UI_MARKERS:
            if pattern.search(body):
                by_file.setdefault(current, set()).add(name)
                examples = hits.setdefault(name, [])
                if len(examples) < MAX_UI_EXAMPLES:
                    examples.append(f"{current}: {body.strip()[:120]}")
    return {
        "hit": bool(hits),
        "markers": sorted(hits),
        "examples": hits,
        "files": {path: sorted(names) for path, names in by_file.items()},
    }


# A file that draws an interface, by its path: the same rule as the companion's
# `merge_gate.py`, so the review and the merge gate agree on what a UI change is.
UI_EXT = re.compile(
    r"\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html?|mdx|hbs|ejs|pug|erb|swift|dart"
    r"|storyboard|xib|xaml)$",
    re.IGNORECASE,
)
UI_DIR_SCRIPT = re.compile(r"(^|/)(components|pages|screens|layouts)/.+\.(js|ts)$", re.IGNORECASE)
ANDROID_LAYOUT = re.compile(r"(^|/)res/layout[^/]*/.+\.xml$")
NOT_UI = re.compile(r"(^|/)(emails?|mail|templates/email)/.+\.(html?|hbs|ejs|mjml|txt)$", re.IGNORECASE)

# The facts files of `references/project-facts.md`, at the repo root as the catalog names them.
FACTS_FILES = ("CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md")
# Markers that say a hunk builds an interface wherever it lives, as a `.js` that builds a
# dialog. A style, template or semantics marker in a non-UI file (`label=` in Python) is
# too weak to send an agent.
STRONG_UI_MARKERS = ("markup", "interaction")
# A UI file of these kinds is a UI change whatever its hunks hold: a `padding:` edit
# matches no marker and still moves pixels.
STYLE_OR_MARKUP = re.compile(r"\.(css|scss|sass|less|html?|vue|svelte|astro|hbs|ejs|pug|erb)$", re.IGNORECASE)
DIFF_FRONTS = ("correctness", "quality", "edges", "rules", "a11y", "design")


def ui_file(path: str) -> bool:
    if NOT_UI.search(path):
        return False
    return bool(UI_EXT.search(path) or UI_DIR_SCRIPT.search(path) or ANDROID_LAYOUT.search(path))


def front(run: bool, reason: str) -> dict:
    return {"run": run, "reason": reason}


def ui_front(paths: list[str], ui: dict) -> dict:
    marked = ui.get("files") or {}
    ui_paths = [p for p in paths if ui_file(p)]
    shown = [p for p in ui_paths if p in marked or STYLE_OR_MARKUP.search(p)]
    if shown:
        return front(True, f"{len(shown)} UI files changed with UI in their hunks")
    strong = sorted(
        {m for p, names in marked.items() if not ui_file(p) for m in names if m in STRONG_UI_MARKERS}
    )
    if strong:
        return front(True, f"hunks build UI outside a UI file ({', '.join(strong)})")
    if ui_paths:
        return front(False, f"{len(ui_paths)} UI files changed, none of their hunks touch UI")
    return front(False, "no UI file changed")


def standard_fronts(paths: list[str] | None, ui: dict, guide: bool) -> dict | None:
    """The diff fronts a standard review runs, decided from the changed-file list.

    Each front gets `run` and a `reason` short enough for the round's cost line. None
    means the file list could not be read, and the caller runs every available front.
    `deep` and `manual` runs ignore this and keep the catalog's availability rules;
    `contract`, `threads` and `ci` rest on the brief, the PR and its checks, so their
    callers decide.
    """
    if paths is None:
        return None
    if not paths:
        return {name: front(False, "empty diff") for name in DIFF_FRONTS}
    facts = [p for p in paths if p in FACTS_FILES]
    if guide:
        rules = front(True, "CODE_REVIEW_GUIDE.md at the root")
    elif facts:
        rules = front(True, f"the diff edits {facts[0]}")
    else:
        rules = front(False, "no CODE_REVIEW_GUIDE.md and no facts file edited")
    return {
        "correctness": front(True, f"{len(paths)} files changed"),
        "quality": front(True, f"{len(paths)} files changed"),
        "edges": front(False, "standard depth: edges runs only when deep or named (by the person, the route or the review gate)"),
        "rules": rules,
        "a11y": ui_front(paths, ui),
        "design": ui_front(paths, ui),
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Probe the ground a run stands on: branch, diff range, PR, checks, UI."
    )
    parser.add_argument("--repo", default=".", help="Path inside the target git repository.")
    parser.add_argument(
        "--base", default=None, help="Base branch, overriding the PR's own and the repo default."
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    repo, base_override = args.repo, args.base

    git_root = run_ok(["git", "rev-parse", "--show-toplevel"], cwd=repo)
    if not git_root:
        print(json.dumps({"error": "Not inside a git repository"}))
        sys.exit(1)

    cwd = git_root
    root = Path(cwd)
    # `which` first: `subprocess.run` raises FileNotFoundError for a missing executable
    # instead of exiting non-zero, and a traceback here would take down the whole probe
    # on the very machines whose payload is supposed to say `gh_authenticated: false`.
    gh_ok = which("gh") is not None and run(["gh", "auth", "status"], cwd=cwd)[0] == 0

    pr = probe_pr(cwd) if gh_ok else None

    # The PR's own base outranks the repo default, and is resolved before the range: a
    # stacked PR, or one opened against `develop`, otherwise gets the parent branch's
    # commits in every diff below and in the range each front reads as authoritative.
    base = base_override or (pr or {}).get("baseRefName")
    if not base and gh_ok:
        base = run_ok(
            ["gh", "repo", "view", "--json", "defaultBranchRef", "--jq", ".defaultBranchRef.name"],
            cwd=cwd,
        )
    base = base or "main"
    merge_base, _ = resolve_merge_base(base, cwd)
    diff_range = f"{merge_base}...HEAD" if merge_base else None

    branch = run_ok(["git", "branch", "--show-current"], cwd=cwd)

    result = {
        "git_root": cwd,
        "branch": branch,
        "upstream": run_ok(
            ["git", "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], cwd=cwd
        ),
        "base_branch": base,
        "merge_base": merge_base,
        "diff_range": diff_range,
        "diff_stat": run_ok(["git", "diff", diff_range, "--stat"], cwd=cwd) if diff_range else "",
        "files_changed": (
            run_ok(["git", "diff", diff_range, "--name-status"], cwd=cwd) if diff_range else ""
        ),
        "uncommitted_changes": run_ok(["git", "status", "--short"], cwd=cwd) or "",
        # `uncommitted_changes` stays the raw text for the readers that list files;
        # `dirty` is the one to branch on.
        "dirty": bool(run_ok(["git", "status", "--porcelain"], cwd=cwd)),
        "gh_authenticated": gh_ok,
        "pr": pr,
        "checks": probe_checks(cwd, pr["number"]) if pr and pr.get("number") else None,
        "code_review_guide": (root / "CODE_REVIEW_GUIDE.md").is_file(),
        "ui": probe_ui(cwd, diff_range) if diff_range else {"hit": False, "markers": [], "examples": {}},
    }
    names = (
        run_ok(["git", "-c", "core.quotePath=false", "diff", diff_range, "--name-only"], cwd=cwd)
        if diff_range
        else None
    )
    paths = None if names is None else [p for p in names.splitlines() if p]
    result["standard_fronts"] = standard_fronts(paths, result["ui"], result["code_review_guide"])

    if not merge_base:
        result["warning"] = f"Could not find merge base between {base} and HEAD"

    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
