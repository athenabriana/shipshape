# A round and its fixes

Steps 5 and 6 of `/ss:design` read this page: what every round does, the verdict words, and
how the fixes land before the next round. The round structure (round 1 full, at most 2
scoped rounds, fixes in batches, when it stops) is the loop engine of
`<plugin-root>/references/goal-loop.md`; this page says what a screen adds to it, with the
critic, the auditor and the checks script as the round's judges.

## A round

Every round is the same, from round 1 to the last, in create mode (the rebuild, the design,
the build) and in critique mode:

1. **Screenshots.** Render the target and capture every task the goals name, each step, the
   state right after each key action, and the states it passes by (empty, loading, error,
   disabled, hover, focus, overflow), at a
   desktop width and at 390 px, with the one capture script of `design-loop.md` "One capture
   script per round", into `shots/r<N>/`. A canvas or a mockup is rendered by
   `canvas-target.md`. After round 1 the round is scoped, by `design-loop.md` "Scoped
   rounds". The same call runs the rendered accessibility checks (`a11y-pass.md` §3), takes
   the style snapshot the checks script reads ("The checks script" below) and, on a build
   against its mockup, the regions of `create.md` "Build and compare". Keep the paths it
   prints: the session opens no image.
2. **The critic first, isolated.** One `Agent` call with
   `subagent_type: "ss:ss-design-critic"`, fresh and memoryless, with the prompt
   `design-loop.md` "Dispatch the critic" lists. Its prompt carries **no automated
   finding**: not the auditor's, not the checks script's, not the design system pass's,
   this round's or an earlier one's. Only the critic's own open findings ride into its next
   round, so a checklist never anchors its eye. Beside it, in the same message, one
   `subagent_type: "ss:ss-a11y-auditor"`, fresh and memoryless, given the screenshots, the
   source, the tokens, the rendered checks of step 1, the round's open accessibility
   findings, the target kind, the round's kind, number and cap, and the paths of
   `a11y-pass.md` and `<plugin-root>/skills/review/references/front-a11y.md`. Record each
   agent's id in `state.json` as it is dispatched.
3. **The verdict word**, by "The verdict words" below, read as soon as the critic returns.
   `recapture` sends the round back to step 1 for the captures it names: nothing is pooled
   and the auditor's answer on the rejected captures is set aside.
4. **The checks, after the critic's verdict.** Run `<plugin-root>/scripts/design_checks.py`
   on the snapshot, and the design system pass (`design-system-pass.md`) when a design
   source resolved on code. Their findings join the pool; they never reach the critic.
5. **Pool the findings.** One numbered list across the sources: each item with its source
   (critic, accessibility, checks, design system), its severity in its own words (High,
   Medium, Low for the critic, the checks and the design system; Critical, Major, Minor,
   Enhancement for accessibility) and its screenshot or `file:line`.
6. **Decide the round.** It is **pleased** only when the critic's verdict is `ship` (which
   means `pleased` and `goals_achieved` both true) and no accessibility, checks or design
   system finding is open. A check the auditor lists as "not reachable on a canvas" blocks
   nothing: it rides to the build. A pleased round, round 1 or a scoped one, ends the loop:
   there is no final full pass. After the 2nd scoped round (or the person's cap) the loop
   stops with what is open listed, by `goal-loop.md` section 10.
7. **Show the convergence**, by `design-loop.md` "Convergence", as the round's line in the
   task list, the banner first when degraded.

In critique mode with no fix asked, round 1 ends here: go to the report.

## The verdict words

The critic returns exactly one `verdict`, and the round reads it before anything else:

- **`recapture`**: the screenshots cannot be judged. A blank or half-loaded page, a spinner
  where content should be, a login wall, a crop that cuts the region in question, the wrong
  width, the wrong state, a cookie banner over the content, a canvas board that rendered
  empty. The critic names each bad capture and why; nothing else is judged. The round
  retakes those captures and dispatches a fresh critic. Two `recapture` verdicts on the same
  capture make it a blocker: the banner names it and the report says the screen was not
  judged.
- **`fix`**: the screenshots are good and there is something to send back: any finding, any
  goal not achieved, a capture the critic asks for in `missing` (a screenshot it was not
  given, unlike a region scored `missing`, which the build lacks).
- **`ship`**: nothing to send back and every goal achieved or deferred to the build with its
  ground.

## Fix, then the next round

By `design-loop.md` "Fix, then repeat", on the surface the target lives on:

- **At most 8 fix groups per round.** The critic's `material_fixes` are its groups, in its
  order. Group the other sources' open findings by cause the same way (the same token, the
  same component, the same pattern across screens), rank every group by its highest
  severity (accessibility Critical and the critic's High first, the critic's own order kept
  among its groups), and fix the first 8. The rest stay open
  and ride to the next round as they are; the round's line names how many rode. A fix that
  touches a shared token or component counts as one group, however many findings it closes.
- **On a canvas or a mockup**, the fixes are edited in the loop folder's copy of the boards,
  every fill board's height measured again, and the surface republished to its own URL, by
  `canvas-target.md`.
- **On the mockup path** of a code target, the fixes land on the mockup first, through
  `create.md`, and the code is written from the approved mockup.
- **On the real screen**, fix the chosen groups in the code. An accessibility fix is the
  concrete fix its row names.
- **End each round at a clean step**: commit the code that changed, in the repo's
  conventional style, or republish the surface; then write `state.json`. Pushing and a PR
  are `/ss:ship`'s, offered at the gate.

Then the next round, with the critic's own open findings and refusals in its prompt. The
loop stops only as `design-loop.md` "When the loop stops" says: the verdict `ship` with no
other finding open, the person's cap, or the usage window running low (read with
`mcp__ccd_session_mgmt__get_usage` after each round, by `long-run.md`).

## Refusals, written down

A finding is refused only on purpose and only with a ground the next round can check: it
contradicts the person's request, a goal or the design source (quoted), or it is a false
positive of the checks script (the measured value quoted). Every refusal goes into
`<loop folder>/refusals.md`, one row each, at the moment it is made:

| finding | source | round | reason, quoted | by  |
| ------- | ------ | ----- | -------------- | --- |

A refusal is never a way to end the loop: the finding is not hidden, reworded or worked
around so a judge stops seeing it, and a check is never edited to pass. A refused finding
rides into the next round with its row, to the judge that raised it: the critic gets its
own refusals, the auditor its own, and one that contests it reopens it. A checks or design
system refusal has no judge to contest it, so it carries the measured value and the quoted
source, the checks run again each round and keep reporting it, and the report shows it
beside the refusal for the person to weigh. The report lists every row.

## The checks script

`<plugin-root>/scripts/design_checks.py` holds the rules a script can decide with no
judgment, so they never depend on the critic's eye:

- **contrast**: text below 4.5:1 against its background, 3:1 for large text (24 px, or
  18.66 px bold);
- **tiny-text**: any text under 12 px;
- **heading-skip**: a heading level skipped going down (an `h2` followed by an `h4`);
- **drift**: a painted color or font size that is not in the design sources' tokens, when
  `--tokens` is given.

It reads a style snapshot of the rendered page: a JSON list of the visible text elements
with their tag, text, computed color, effective background, font size and weight. The
round's capture script runs the snippet `design_checks.py snippet` prints on each screen and
writes the result as `shots/r<N>/<screen>-<width>.styles.json`; with an MCP browser, run it
through `evaluate_script` (Chrome DevTools MCP) or `javascript_tool` (Claude in Chrome)
inside the round's batched calls and save it the same way. Then:

```bash
python3 <plugin-root>/scripts/design_checks.py check shots/r1/home-1440.styles.json --tokens DESIGN.md --surface admin
```

Pass `--tokens` once per design source that speaks for the screen (the token file the build
reads, the root `DESIGN.md`), and `--surface <name>` when `DESIGN.md` has a
`## Surface: <name>` section for it, so its override values never read as drift.

It prints one JSON object: `findings` (each with `rule`, `severity`, `where`, `what`,
`measured`), `counts`, and `skipped`: each element a rule could not judge (a background
image, a color format it cannot read, a size that is not a number), with why. A skipped
element is checked by eye and the auditor, never counted as a pass. A canvas or a mockup
board is snapshotted the same way, from its local file. A snapshot that cannot be taken is
the banner's case, never a pass.
