# Create: the surface, the rebuild, the directions and the build

Create mode of `/ss:design` reads this page before the first artboard. It holds the one
creation logic ss has for interface work: which surface the design goes on, the faithful
rebuild of an existing screen, the directions dealt before building, the lock, the design
on top, the approval and the build compared with the locked mockup. The canvas and the HTML
mockup follow the same steps; only the surface differs. `show-for-review.md` and
`design-loop.md` point here for it.

## The surface

The design goes on a Claude Design canvas when the account has the Design type, else on an
HTML mockup.

1. **Look for the Design type.** Load `Artifact` with `ToolSearch` (`select:Artifact`), then
   call its `quickstart` action with `intent: "design"`. When it names the Design type,
   create the canvas from that type and publish to it, as its result says.
2. **No Design type:** build an HTML mockup and publish it as an Artifact page
   (`quickstart` with `intent: "other"`, then the page guidance it loads), under the banner
   of the first row below.
3. **No `Artifact` tool at all:** write the mockup as local HTML files in the loop folder
   and send the index with `SendUserFile`, `display: "render"`, under its banner below.

Both surfaces use the same layout in the loop folder, so one renderer screenshots both:

```
<loop folder>/canvas/
├── canvas.json            # order and boards: each board keyed by its file, with w, h, expand
├── before.dc.html         # (a canvas) or before.html (a mockup): one file per board
└── ...
```

On a canvas the boards are its artboards, read and republished by `canvas-target.md`. On
an HTML mockup each board is one HTML file of its own, and the published page is an index
that lays the boards out as labelled cards, with the board files published beside it
(`files` of the `Artifact` tool). Every round renders the boards with
`<plugin-root>/scripts/render_canvas.py`, by `canvas-target.md`.

### The banner, every case

One line, at the top of the sheet, of every round's line in the task list and of the
report, for as long as the case holds:

| WHEN                                                   | THE BANNER SAYS                                                        |
| ------------------------------------------------------ | ---------------------------------------------------------------------- |
| the account has no Design type                         | no Design canvas on this account (HTML mockup page instead)            |
| a canvas board uses holes, `<sc-for>` or `<dc-import>` | board `<name>` does not render outside the canvas (judged on `<what>`) |
| `Agent` cannot dispatch the critic or the auditor      | no subagents (`general-purpose` with the agent's body, or self-judged) |
| no tool can render the target                          | no renderer (accessibility on the source only, no visual check)        |
| `design_checks.py` fails or has no snapshot            | design checks did not run (`<the error>`)                              |
| no `Artifact` tool at all                              | no Artifact tool (local HTML mockup, sent as a file)                   |
| the critic says `recapture` twice on one capture       | screen `<name>` could not be captured (not judged)                     |
| no `Agent` tool at all                                 | no subagents (self-judged)                                             |

## An existing screen: the faithful rebuild first

A change to a screen that exists starts from that screen, so the mockup is close to the app.

1. **Read the codebase**, by `setup.md` "Read the codebase": the components, layouts,
   routes and theme in `<loop folder>/context.md` are what the rebuild draws with.
2. **Screenshot the running app** at a desktop width and 390 px, by `design-loop.md` "Real
   visuals, always", into `shots/before/`.
3. **Rebuild it on the surface** as closely as you can: the app's real tokens, type,
   spacing, components and copy. Put the screenshot beside the rebuild on a board labeled
   "Before".
4. **Loop until the match is faithful.** The critic compares the rebuild with the
   screenshot region by region, the method of "Build and compare" turned around: the
   regions are named from the app's screenshot, the rebuild is what is judged, and
   `missing` means the app has it and the rebuild does not. The rebuild is fixed until every
   region is `match`. This loop has one goal, the match, and the round cap of `goal-loop.md`
   section 7. When the cap stops it with a region still off, the directions are dealt on the
   rebuild as it is, and the unmatched regions go in the direction question as one line
   each, so the person locks a direction knowing what the base gets wrong.

A new screen has no screenshot: its boards start from the app's tokens and components as
`context.md` lists them, so it looks like it belongs.

## Deal the directions, then lock one

Before the change is designed in full, deal **2 or 3 directions** as equal cards, so the
person picks a direction before the detail is spent on one.

- **Equal cards**: each direction is one board of the same size and finish, labeled by a
  short name of what it does ("Dense table", "Cards by status"), never "A (recommended)".
  No card is drawn bigger, brighter or more finished than another.
- **Each one is real**: it uses the app's components and tokens (or the design contract's),
  shows the main task's key state, and differs from the others in a decision that matters
  (layout, hierarchy, density, flow), not in color alone.
- **The UI references** (`ui-references.md`) sit on a "References" board beside them.
- **Ask once** through the question tool or a decision sheet, the surface open first by
  `show-for-review.md` "Open every document in the chat": one line per card on what it does
  and what it gives up, the recommended card first in the options (the recommendation lives
  in the question, not on the cards), plus "None of these: tell me what to change".

The card the person picks is **locked**: from here the locked board is the reference, the
design is built out from it, and every later judgment (the design rounds, the build) is
against it. A direction the person rejects in full is dealt again once, with their words
quoted; a second rejection is a question about the goals, by `/ss:clarify`.

In a work session the cards and the question go to the orchestrator by
`<plugin-root>/references/front-contract.md`, the surface's URL beside them.

## Design the change on the locked direction

Build the change out on the locked direction: every task the goals name, every state it
passes by, at a desktop width and 390 px. Then run the rounds of `round.md` on it until the
critic says `ship` and the goals are achieved, before the person sees it.

Ask for approval with the surface open, through the question tool or a decision sheet:
what each board shows, the critic's last verdict and what rides to the build. Each change
the person asks for, from their comments on the boards, is made on the same surface, the
rounds run again on what changed, it is republished to the same URL and asked again.

## The real-screen path

When the person picked the real screen, the change is built in the app directly, and the
creation logic shrinks:

- **No faithful rebuild**: the running app is its own before.
- **Directions as sketch cards**, only when the change designs something new (a screen, a
  flow, a layout): 2 or 3 small HTML sketches drawn inline with
  `mcp__visualize__show_widget`, equal like the cards above, and the person locks one. A fix
  to an existing screen skips them.
- **The loop runs on the built screens**, with the locked sketch as the reference for its
  layout and hierarchy.

## Build and compare

On the mockup path, write the code only after the person approves a version, and build that
one. Then run the rounds of `round.md` on the built screens with the locked, approved
mockup as the reference.

The comparison is **region by region**, never from one full-page thumbnail:

1. **Name the regions** once, from the mockup: the header, the navigation, each block of
   the main content, each card or row type, the footer, each dialog. Keep the list in
   `<loop folder>/regions.json`, each region with its name and the selector or bounding box
   that finds it on each side.
2. **Capture each region on both sides** at the same width, in the round's one capture
   script (`<plugin-root>/references/design-loop.md` "One capture script per round"): an
   element screenshot of the built page and the same region of the mockup board, into
   `shots/r<N>/regions/`, named `<region>-build.png` and `<region>-mockup.png`.
3. **The critic scores each region**: `match`, `missing` (the mockup has it, the build does
   not) or `contradicted` (both have it and they differ in what the user sees or does). Each
   `missing` or `contradicted` region is a finding with criterion `match`, `High` when it
   changes what the user sees or does, `Medium` otherwise.
4. **The full pages ride beside the regions** for the whole layout, never as the evidence of
   a region's match.

The build is faithful when every region is `match` or carries a refusal in
`refusals.md` with its reason (a component the app does not have, a goal the mockup could
not carry). The report shows the region table.
