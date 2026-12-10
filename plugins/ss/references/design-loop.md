# Design-review loop: build, screenshot, critic, fix, repeat

Every interface change runs through this loop before it is called done: build it, take
screenshots of the running thing, have the `ss-design-critic` agent judge them, fix what
it finds, and repeat until the critic is pleased and the goals are achieved. This page is
the design judge of `/ss:iterate`. The loop itself is the one engine,
`<plugin-root>/references/goal-loop.md`: proposing and approving the goals, deferred goals,
fixing in batches, round 1 then at most 2 scoped rounds, convergence, the loop folder and resuming
after a restart, and when the loop stops. This page adds only what an interface needs: when
the loop runs, how to take the screenshots, how to dispatch the critic, and what its report
shows. `/ss:design` is iterate's door for a screen, in both its modes, and runs this judge
with the `ss-a11y-auditor` and the design checks script beside it; a work session, a
`/ss:go` run, `/ss:review`'s design front and a plain session follow the same page.

## When it runs

On any change a person sees: a screen, a component, a page, a flow, a mockup, a design
canvas, a print layout. It runs after the build and before the change is reported done,
asked for review, or shipped. On the mockup path it runs three times over, on the faithful
rebuild, on the design and on the build, each against its reference; on the real-screen
path it runs once, on the built screens. How each of those is made (the surface, the
rebuild, the directions, the lock, the region comparison) is `/ss:design`'s creation logic,
`<plugin-root>/skills/design/references/create.md`.

Before round 1, gather real references for the pattern, by
`<plugin-root>/references/ui-references.md`, once for the whole loop. The critic gets them
in every round.

## Check the goals before round 1

The goals are proposed, checked against their sources and approved once, by `goal-loop.md`
sections 2 and 3, with the design sources and the target itself among the sources. WCAG AA
is always one of the goals. Goals that live in a goals file are read from it each round, by
"Goals that live in a file" in `goal-loop.md`. Two cases are the interface's own:

- **A contradiction** between two sources (a goal of a light theme only and a decisions
  file that keeps a dark one, a settings screen that offers what a goal rules out) is
  raised once, in the opening questions, each side quoted with its file and line and
  the recommended pick first. With nobody left to ask, take the brief's side and name
  it under "decided on my own".
- **A build-only goal** is the interface's kind of deferred goal: one the target kind cannot carry: on a mockup or a canvas, "built
  from the project's components" or "the live keyboard walk passes". Mark it build only,
  with the ground ("a canvas cannot mount ui-sdk"). The critic records it as
  `deferred_to_build`, it does not hold back `goals_achieved`, and the report carries it to
  the build. What the mockup must already show for it is still judged.

## The loop folder

The loop folder, its `state.json` and resuming after a restart are `goal-loop.md` section 9.
An interface loop keeps two folders of its own beside the shared ones:

```
<loop folder>/
├── shots/r<N>/       # each round's screenshots, contact sheets and shots.json
└── canvas/           # a canvas target's artboard files, the copy each round edits
```

A round's screenshots that are missing from `shots/` are taken again before anything is
judged.

## Real visuals, always

The loop judges screenshots of the running thing, never code alone. Reading the source
tells you what was meant; the screenshot tells you what the user gets.

- **Run it.** Start the app, page or component in an isolated instance (a dev server on
  its own port, a debug build, a story), never the instance the person is using.
- **Capture it** with whatever is at hand, in this order of preference, driven by the
  capture script of "One capture script per round" below:
  1. **Claude in Chrome** (`mcp__claude-in-chrome__*`), loaded by the `chrome-browser`
     skill: navigate, resize, act, and screenshot.
  2. **The built-in browser** of the desktop app, by its own skill.
  3. **The `run` skill**, which launches the project and drives it for screenshots.
  4. **The app's own screenshots**: an Electron debug port, a test harness that writes
     images, a design tool's export.

  Load each tool with `ToolSearch` before saying it is missing.

- **Cover the tasks.** For each task a user comes to do, capture every step and the state
  after it, the state right after each key action included (the progress, the
  confirmation or the changed state, and the confirm or undo of a destructive action), so
  the critic can judge feedback. Add the states the tasks pass by: empty, loading, error, disabled, hover,
  focus, overflow. Capture a web UI at a desktop width and at a phone width (390 px).
- **A Design canvas or an HTML mockup** is read into the loop folder and rendered locally,
  by `<plugin-root>/skills/design/references/canvas-target.md`.
- **Name the files** by task and step (`checkout-1-cart.png`, `checkout-2-pay.png`) and
  keep them in the loop folder's `shots/r<N>/`.

When no tool can render the interface, say so in one line in the report and run the
critic on the closest real visual there is (a canvas export, a mockup image). A review
from code alone is never reported as a visual check.

## One capture script per round

A round takes all its screenshots with one call. Write the capture script once, at
`<loop folder>/shots/capture.<ext>`, in whatever the tools at hand drive: a Node or Python
script over a local Chrome or Chromium's DevTools protocol, Playwright, or the app's own test
harness. A headless `chrome --screenshot` call needs no library. An MCP browser (Claude in
Chrome, the built-in browser) joins only when its screenshot tool saves to a path: the round's
shots then go out as one batched series of calls (`browser_batch` where the tool has it). A
tool that returns the image inline would put it in the session's context, so the round uses a
script instead. The script:

- walks every task, step, state and width the goals name, clicks and types included, and
  writes each image into `shots/r<N>/` under its task-and-step name;
- writes the round's other captures beside the images when the round needs them: the
  region crops of `create.md` "Build and compare", the focus walk and the accessibility tree
  of `a11y-pass.md` section 3, and the style snapshot of `round.md` "The checks script";
- checks that each file exists and is not empty;
- prints only the paths it wrote, one per line, and one line for each capture that failed,
  with why.

A scoped round passes the script the screens to take again, so it covers the changed
screens and every screen an open finding cites in the same single call. When the script
breaks, fix it once and keep it for the next round. The same single call covers the
`render_canvas.py shoot` of a canvas, which already takes every board in one run.

## Only the judges read the images

The session that runs the loop works from paths. It hands each round's paths to the
`ss-design-critic` and the `ss-a11y-auditor`, and those two agents open the PNGs; a run that
has no `Agent` tool is the one exception, where the session critiques the shots itself
("self-judged", below). A capture that cannot be judged comes back as the critic's
`recapture`, with the reason, so the session never needs to look. A contact sheet and a
board built for the person are made from the files, the same way.

## Dispatch the critic

One critic per round: one `Agent` call with `subagent_type: "ss:ss-design-critic"`, fresh
and memoryless, as hard to please in the last round as in the first. The prompt carries, in this order:

1. The screenshot paths, grouped by task and step, with the widths: every one in round 1,
   and in a scoped round the changed ones at full resolution plus a contact sheet of the
   rest, by "Scoped rounds" below.
2. The tasks in plain words.
3. The design sources the project has: the token file, the component library's path, the
   visual direction (the root `DESIGN.md`, `design/<surface>.md` or a path the brief names). None
   is required.
4. The round's work: round 1, everything; a scoped round, the critic's own open
   findings with their numbers (never another checker's), the screens that changed, the fix groups applied, and the
   cost line of `goal-loop.md` section 7 (the screens captured again and carried, the
   agents dispatched and skipped with each reason). Beside an open finding goes the
   builder's question when its words were not enough to fix from ("which of the two
   buttons?"); the critic answers it in that finding's `evidence`.
5. The goals: the brief's goals and acceptance criteria, numbered, copied as written, each
   build-only goal marked with its ground. The critic judges each one.
6. The reference, when there is one: the screenshot of the app that a mockup rebuilds, or
   the approved canvas that a build must match.
7. The real UI references for the pattern, gathered by
   `<plugin-root>/references/ui-references.md`: each screenshot path with its product,
   why it fits and its link, and the source they came from. Every round gets the same set.
8. The round number and the cap: 2 scoped rounds after round 1, or the one the person set
   in the brief.

The critic's file caps its answer at 1,200 words, findings only. The builder keeps that
object and fixes from what each finding says it saw, its screenshot path and the file, never
a transcript of the critic's reading. A finding the builder cannot act on from its words goes
back as the question of item 4, and a screenshot the critic needs goes in `missing`.

Never send the builder's own opinion, a self-score, the time spent, the history of the
build, or any automated finding (the a11y auditor's, the checks script's, the design system
pass's): those join the pool after the critic returns, by
`<plugin-root>/skills/design/references/round.md`. The critic judges what is on the screen.

When `Agent` cannot dispatch `ss:ss-design-critic`, run a `general-purpose` subagent with
`model: "opus"` whose prompt opens with the body of
`<plugin-root>/agents/ss-design-critic.md` below its frontmatter, verbatim. Say so in one
line. With no `Agent` tool at all, critique the
screenshots yourself against that file, and mark the round "self-judged" in the report,
under the degraded banner of `<plugin-root>/skills/design/references/create.md`.

### The model: Opus

`ss-design-critic` and `ss-a11y-auditor` declare `model: opus` in their definitions, so
every dispatch of either runs on Opus with no `model` field on the call, at every depth and
in every skill that dispatches them. A `general-purpose` fallback does not read that
frontmatter, so it passes `model: "opus"` itself. The session's own model keeps the fixes.

## Scoped rounds

`goal-loop.md` section 7 holds the rule; on an interface it reads this way. Round 1 judges
everything. After it, each round is **scoped**: the critic and every
checker judge only the screens or artboards changed since the last round, at full
resolution, plus every screen an open finding cites, with a contact sheet of everything
else for context (`<plugin-root>/scripts/render_canvas.py sheet` over a `shots.json` that
lists them). A finding the critic spots on the sheet is a finding like any other, and a
screen it needs in full goes in `missing`.

There is no final full pass: a scoped round that comes back pleased with every goal
achieved and no checker finding open ends the loop. The trade-off is a regression on a
screen nobody captured again, so a scoped round captures in full every screen a changed
token, shared component or layout reaches, not only the screen a finding named, and every
screen a goal not yet achieved depends on, so no goal waits on a tile. At most 2 scoped
rounds run after round 1 unless the person set another cap or asked for no limit, by
`goal-loop.md` section 7.

## Fix, then repeat

Fix by `goal-loop.md` section 6. On an interface, every severity is fixed (High, Medium
and Low, since the critic is pleased only when it would send nothing back), a shared cause
is the same token, the same component or the same pattern across screens, and a refusal's
ground is the person's request or the design source, quoted. A round fixes at most 8 groups,
in the order of the critic's `material_fixes` with the other checkers' groups ranked beside
them by severity; the rest stay open and ride to the next round, by
`<plugin-root>/skills/design/references/round.md` "Fix, then the next round". Then:

- **A finding that asks for a screenshot** you did not send, and every `missing` entry, is
  fixed by taking it.
- **End the round at a clean step**: commit the code that changed, or republish a canvas
  to its own URL, and write `state.json`.
- **Take new screenshots** of every task the fixes touched, with the round's one script call, then dispatch a fresh critic
  with its own open findings, scoped by the section above.

## Convergence

Convergence is `goal-loop.md` section 8, counted across every source the round pooled, by
the critic's severities: "round 3: goals 4 of 5 achieved, 17 open (High 2, Medium 9, Low
6); trend 24, 28, 17".

## When the loop stops

The loop stops by `goal-loop.md` section 10. On an interface, "the judge is pleased and
every goal is achieved" means the critic returned the verdict `ship` (`pleased` and
`goals_achieved` both true) in the same round, round 1 or a scoped one. Short of that, the round cap (2 scoped rounds
after round 1), the usage window (stopped at a clean step, committed or republished,
pushed, reported) or the person's cap ("at most 3 design rounds") ends it; the report lists
each open goal and finding with what is missing, and the interface is never called done.

## Report

The report of `goal-loop.md` section 11, with the critic's two verdicts as the judge's
verdict and its severities in the trend. An interface adds:

- **Carried to the build**: each build-only goal and each check the target kind could not
  reach, with its ground.
- **A board of the final screenshots**, by `<plugin-root>/references/show-for-review.md`,
  next to the before when the change edits an existing screen.
