# Setup: the mode, the target, the codebase and the opening questions

Steps 1 to 3 of `/ss:design` read this page: what step 1 resolves, what step 2 reads before
any design, and what step 3 asks in its opening questions.

## The mode

- **Create** (the default): design a new screen or a change to one, by `create.md`, then
  build it and compare. Picked by "design", "desenha essa tela", "mockup", "protótipo", a
  feature with a screen, or `/ss:design` with a request.
- **Critique**: picked by `/ss:design critique`, or a request to judge a screen with no
  diff: "ui critique", "critica essa tela", "design review", "design critique", "is this UI
  good", "a11y", "accessibility audit", "WCAG", "contrast". It runs round 1 and reports, and
  fixes nothing unless the request asks for fixes ("and fix it", "until it's good",
  "corrige"), or the person picks "Fix it until pleased" at the gate. A target that cannot
  be edited from here (someone else's site, screenshots with no code here, a canvas the
  person does not own) is never fixed.

Say in one line which words set the mode. A request that names a diff, a branch or a PR is
`/ss:review`'s: say so and hand it over.

## The target

| target                          | how it is rendered                                                                   | what a fix edits          |
| ------------------------------- | ------------------------------------------------------------------------------------ | ------------------------- |
| a URL, localhost, a running app | opened in the browser or app tools, by `design-loop.md` "Real visuals, always"       | the code behind it, here  |
| a folder or files of UI code    | run in an isolated instance (a dev server on its own port, a story, the `run` skill) | those files               |
| a Design canvas                 | its artboards read into the loop folder and rendered locally, by `canvas-target.md`  | the canvas, republished   |
| an HTML mockup page             | its boards read into the loop folder and rendered locally, by `canvas-target.md`     | the mockup, republished   |
| a mockup image or export        | read as given                                                                        | the mockup's source       |
| screenshots                     | read as given                                                                        | the code, when it is here |
| nothing named                   | the UI of the current project, run as a folder                                       | the project's UI files    |
| nothing yet (create mode)       | the boards `create.md` builds                                                        | the surface               |

A canvas or a mockup page as the target of critique mode is fixed on itself, with no
faithful rebuild and no build step. Code is never judged from its text alone: a folder is
rendered and screenshotted first. When nothing can render it, the banner says so, the
accessibility pass runs on the source alone, and no round is reported as a visual check.

## The design sources

From `<plugin-root>/skills/review/references/front-design.md` §1: a token source the build
reads, then the visual direction (the root `DESIGN.md`, `design/<surface>.md`, or a path
the brief names). Keep every rung that resolves. None is required: with none, create mode
offers the design contract (`design-contract.md`), the critic judges the screens on their
own craft, and the design system pass is skipped, said in one line.

## Read the codebase

On an existing app, before the first board or the first critic round, read what the app
already decides, and write it to `<loop folder>/context.md`, one section each:

- **Components**: the shared UI components (buttons, fields, dialogs, tables, cards, nav),
  each with its path and the props that change how it looks.
- **Layouts**: the page shells, grids and breakpoints the screens sit in.
- **Routes**: the screens there are, by route or entry point, and which one the request
  touches.
- **Theme**: the tokens (colors, type, spacing, radius, shadow), dark mode, and where the
  build reads them.

Find them with `Glob` and `Grep` over the UI folders (components, layouts, pages, routes,
theme or tokens files, the Tailwind config); read the files the request's screen uses in
full. The directions, the rebuild and the critic's design sources all draw on this file. A
project with no UI code yet writes "none" in each section and leans on the contract.

## The loop folder

The state, the screenshots, `context.md`, `regions.json`, `refusals.md` and any tool the loop
writes live in the loop folder, by `design-loop.md` "The loop folder": the notes folder the
brief names, else `~/.ss/runs/<slug>/`. A `state.json` there is a restart: resume from it,
never start round 1 over.

## The UI references

Three to six real screens that solve the same pattern, gathered once before the first board
or round 1 by `<plugin-root>/references/ui-references.md`, with the source said in one line.
They go on the "References" board in create mode and to the critic in every round.

## The opening questions

Follow `<plugin-root>/references/long-run.md`. Before the first board or screenshot, list
what the request, the brief and the repo leave open, and ask it all through the question
tool (`<plugin-root>/references/handoff-gate.md`), each question with a default, the first
one saying the run then goes to the end, asking again only on a real blocker or the
direction lock. The banner, when degraded, opens the first question. The questions, each
only when it is open:

- **The goals.** What the screen should let a user do and what done looks like, numbered,
  each with the screenshot of a named state or the check that confirms it, by
  `goal-loop.md` section 2. Copied from the request or the brief when they state them; else
  `/ss:clarify` proposes them here, with defaults drawn from what the screen plainly is.
  WCAG AA is always one of them, unasked.
- **The goals' contradictions**, by `design-loop.md` "Check the goals before round 1", both
  sides quoted, the recommended pick first. Build-only goals are no question: they are
  marked with their ground in the first question.
- **Mockup first, or straight to the real screen**, in create mode on code: "Start on a
  mockup, or go straight to the real screen?", the mockup first and recommended. A target
  that is already a mockup or a canvas skips it.
- **The design contract**, in create mode when no design source resolved: "Write a design
  contract (DESIGN.md) first?", yes first and recommended, by `design-contract.md`.
- **The round cap**, unless the request set one: "2 scoped rounds (default)" first, then
  "No limit", then a number, by `goal-loop.md` section 7.

On a canvas, the first question also says that each round renders and screenshots it: running
this skill is the ask the Design type waits for before verifying.

A request that settles every one needs no question. In a work session the questions travel to
the orchestrator as one message, by `<plugin-root>/references/front-contract.md`.

On code, work on a branch of its own (`design/<slug>`) when the tree is on the default
branch, never on the one the person has checked out with their own changes.
