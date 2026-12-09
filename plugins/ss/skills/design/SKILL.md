---
name: design
description: Designs a screen and judges one, always on real visuals. Create mode, the default, reads the codebase, designs on a Claude Design canvas (else an HTML mockup page), rebuilds an existing screen faithfully first, deals 2 or 3 directions for you to lock, then builds it and checks the build region by region against the mockup. Critique mode (/ss:design critique) judges a page, app, mockup, canvas or folder with no diff, the ss-design-critic and the accessibility auditor each round, and fixes nothing unless asked. Both loop round 1 plus at most 2 scoped rounds, WCAG AA always a goal. Use when the user says "design", "redesign", "desenha essa tela", "mockup", "protótipo", "is this UI good", "does this folder follow the design system", "ui critique", "critica essa tela", "design review" or "design critique" of a screen, mockup or folder, "a11y", "accessibility audit", "WCAG" or "contrast". A design review of a diff, a branch or a PR is /ss:review's design front, not this skill.
license: MIT
metadata:
  author: Athena Briana - github.com/athenabriana; the accessibility pass absorbed from /ss:review's a11y front, itself from rafael's ui-accessibility skill (loja inspira-skills, MIT); directions dealt as cards, the region comparison, the isolated critic, the verdict words and the degraded banner after pbakaus/impeccable (Apache-2.0); refusals kept with their reason after Leonxlnx/taste-skill; the design contract after google-labs-code/stitch-skills and ui-ux-pro-max; the codebase read after superdesign
  version: 2.0.1
---

# Design

`<plugin-root>` is `${CLAUDE_PLUGIN_ROOT}`: use that directory wherever this skill or a page it
reads writes `<plugin-root>`.

One skill for interface work, in two modes, always judged on what the user gets:

- **Create** (the default): design a new screen or a change, on a Claude Design canvas when
  the account has the Design type, else an HTML mockup published as an Artifact page, with
  the same creation logic on both; then build it and check the build against the mockup.
- **Critique** (`/ss:design critique`, or any critique trigger): judge a page, an app, a
  mockup, a canvas or a folder of UI code with no diff, and fix nothing unless asked.

Both run `<plugin-root>/references/goal-loop.md` with its judges fixed: the `ss-design-critic`
by `<plugin-root>/references/design-loop.md`, the `ss-a11y-auditor` beside it and the checks
script after it. This skill is `/ss:iterate`'s door for a screen.

A design review of a screen, a mockup or a folder is this skill's; of a diff, a branch or a
PR it is `/ss:review`'s design front.

Hard limits: code is never judged from its text alone; pushing and a PR are `/ss:ship`'s; a
login is asked for once; credentials are never invented or stored.

## The degraded banner

Whenever part of the loop cannot run as written (no Design type, so the mockup is HTML; no
subagents; a board that does not render; no renderer; the checks script failing), the first question,
every round's line and the report open with `⚠️ DEGRADED: <what is missing> (<what runs
instead>)`, by `references/create.md` "The surface".

## 1. Resolve the mode, the target and the surface

Read `references/setup.md` before this step, in full.

- **The mode**: create unless the request uses a critique word of the description, or
  names `critique`. In critique mode, fixes run only when asked ("and fix it",
  "until it's good"); say in one line which reason set the mode.
- **The target**: a URL or app, a folder of UI code, a canvas, a mockup, screenshots, the
  project's UI when nothing is named, or nothing yet (a new screen).
- **The surface** (create mode), by `references/create.md` "The surface". A `state.json` in
  the loop folder means a restart: resume, never start over.

## 2. Read the codebase and the design contract

On an existing app, before any design: its components, layouts, routes and theme, into
`<loop folder>/context.md`, by `references/setup.md` "Read the codebase". With no design
system, offer the design contract by `references/design-contract.md`. Gather the UI
references once, by `<plugin-root>/references/ui-references.md`.

## 3. Ask once, then run

Follow `<plugin-root>/references/long-run.md`: the opening
questions (`<plugin-root>/references/handoff-gate.md`), then run to the end, asking again only on a
real blocker or the direction lock of step 4. Read `references/setup.md` "The opening
questions" for them: the goals with WCAG AA always one of them, their contradictions,
mockup first or straight to the real screen (mockup first, recommended), the design
contract, a cap. On code, work on `design/<slug>` when the tree is on the default branch.

## 4. Create: rebuild, deal directions, lock one

Create mode only. Read `references/create.md` before the first artboard:

1. **Faithful rebuild** of an existing screen: screenshot the running app, rebuild it on the
   surface, and loop the critic until the match is faithful.
2. **Deal 2 or 3 directions** as equal cards on top of the rebuild, built from the codebase
   read and the contract.
3. **The person locks one.** The locked mockup is the reference for everything after.
4. **Design the change** on the locked direction, through the rounds of step 5, then ask
   for approval with the surface open.

On the real-screen path, steps 1 and 2 shrink to sketch cards, by `references/create.md`.

## 5. A round

Read `references/round.md` "A round" before round 1. Every round:

1. **Screenshots** of every task and state the goals name, at a desktop width and 390 px,
   into `shots/r<N>/`, scoped after round 1.
2. **The critic first, isolated**: `ss:ss-design-critic`, fresh, given no automated finding.
   Beside it, the `ss:ss-a11y-auditor`; after it, `<plugin-root>/scripts/design_checks.py`
   (contrast, tiny text, skipped heading, design system drift) and the design system pass
   (`references/design-system-pass.md`) when a design source resolved on code.
3. **The verdict word**: `recapture`, `fix` or `ship`, by `references/round.md` "The
   verdict words"; `recapture` sends the round back to step 1.
4. **Pool the findings** into one numbered list with source, severity and evidence.
5. **Decide the round**: `ship` with no accessibility, checks or design system finding open
   ends the loop; the 2nd scoped round is the last unless the person set a cap.

In critique mode without a fix ask, round 1 ends here: go to the report.

## 6. Fix, then the next round

Read `references/round.md` "Fix, then the next round" before the first fix. At most 8 fix
groups per round, by cause and severity; the rest ride to the next round. A finding refused
on purpose goes into `<loop folder>/refusals.md` with its quoted reason, never gamed. End
each round at a clean step: commit or republish, then write `state.json`.

## 7. Build and compare

Create mode on the mockup path, after the person approves: build the locked, approved
version, then judge the built screen against it **region by region** (match, missing,
contradicted), never from one full-page thumbnail, by `references/create.md` "Build and
compare". The loop of steps 5 and 6 runs on the build with the mockup as the reference.

## 8. Report

Read `references/report-and-edges.md` "The report": the banner when degraded, the verdicts
with `WCAG AA: pass | fail | partial`, the region table, the trend, what rides to the build,
the board, what is still open, the refusals, the UI references, the decisions taken alone,
and the loop folder's path. On a UI PR, the `Design:` line of
`<plugin-root>/references/review-gate.md` goes into its description.

## 9. Gate

In a work session of `/ss:orchestrate`, the gate goes through
`<plugin-root>/references/front-contract.md`. Otherwise one question by
`<plugin-root>/references/handoff-gate.md`, after the board, the first options that apply:

1. critique with findings and a target that can be edited → **"Fix it until pleased
   (Recommended)"** (runs step 6 onward)
2. stopped at a cap or the usage window with findings open → **"Run more rounds"**
3. an approved mockup not built yet → **"Build it (Recommended)"** (runs step 7)
4. fix or build commits on a branch → **"Ship it: I run /ss:ship"**
5. always last → **"Stop here"** (what stays: the commits, the surface, the report; resume
   with `/ss:design`)

## Edge cases

Off the path (no renderer, a login, a branch named, no git repo, someone else's site, an
agent that cannot be dispatched, a fix that breaks a goal, a restart, no direction fits),
read `references/report-and-edges.md` "Edge cases".

## Bundled resources

- `references/setup.md`: steps 1 to 3, the mode, the target, the codebase read and the opening questions.
- `references/create.md`: the surface and the banner, the faithful rebuild, the directions, the lock, build and compare.
- `references/design-contract.md`: the root `DESIGN.md` and its surface sections, for a project with no design system.
- `references/round.md`: steps 5 and 6, a round, the verdict words, the fixes and the refusals.
- `references/report-and-edges.md`: step 8's report and the edge cases table.
- `references/a11y-pass.md`: the accessibility pass, WCAG AA over the rendered target and its source.
- `references/design-system-pass.md`: the target's code against the project's design sources.
- `references/canvas-target.md`: a canvas or an HTML mockup turned into screenshots, the contact sheets, the republish.

Shared: `<plugin-root>/references/goal-loop.md` (the loop engine), `design-loop.md` beside it
(the critic's prompt, when it stops), `show-for-review.md`, `ui-references.md`; the agents
`ss-design-critic` and `ss-a11y-auditor`; `<plugin-root>/scripts/design_checks.py` and
`<plugin-root>/scripts/render_canvas.py`; the criteria shared with `/ss:review`,
`<plugin-root>/skills/review/references/front-a11y.md` and `front-design.md`.
