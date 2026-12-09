# The canvas target: a canvas or an HTML mockup turned into screenshots

A Design canvas, or the HTML mockup page `create.md` falls back to, reaches the round's
screenshots the same way: its boards are read into the loop folder, rendered locally and
republished. This page says how a round gets its screenshots from either surface, what the
clean step is, and what a canvas or a mockup cannot show. As the target of critique mode,
the fixes land on the surface itself: there is no faithful rebuild and no build step.

On an HTML mockup the boards are the page's own files (one HTML file per board, plus the
index that lays them out), listed in a `canvas.json` of the same shape, by `create.md` "The
surface". Every step below runs on it unchanged; the not-static rule never fires there.

## Verifying is the ask

The Design type tells a session not to render or screenshot a canvas unless the person
asked. Running `/ss:design` on a canvas is that ask: every round renders and
screenshots it, and says so in one line in the opening questions.

## Turn the canvas into screenshots

The canvas page needs a claude.ai sign-in, so it is not opened in a headless browser.
Each round renders the artboards locally instead:

1. **Read the artboards** with the `Artifact` tool: list the canvas's files
   (`action: "list"`, `scope: "files"`), then read the board list (`canvas.json`) and every
   artboard's `.dc.html` with `action: "read"` and `paths`, into `<loop folder>/canvas/`,
   by `design-loop.md` "The loop folder".
2. **Check what renders.** `render_canvas.py plan` lists the boards in canvas order. The
   script is `<plugin-root>/scripts/render_canvas.py`, run with `python3`; `plan`,
   `measure` and `shoot` take the canvas folder. An artboard that uses
   `{{holes}}`, `<sc-for>` or `<dc-import>` only renders inside the canvas: it comes back
   under `not_static`. Say so in one line, and judge it on the closest real visual there
   is (the person's screenshot of the canvas, or the static boards it composes). It is
   never reported as rendered.
3. **Measure the fill pages.** A board with `expand: "fill"` needs its `h` equal to the
   page height at its `w`. `render_canvas.py measure` returns each fill board's height at
   its width and at 390 px, and lists under `stale` every board whose declared `h` is off.
   A fix that changes a fill page's content sets its `h` from this before the republish.
4. **Screenshot every board** with `render_canvas.py shoot`, into
   `<loop folder>/shots/r<N>/` with `--prefix r<N> --widths 390`: each board at its own width, each
   fill board also at 390 px, at the measured heights. `shots.json` lists the files.

   When Chrome is not at hand for the script, write the loop's capture script over the
   local files instead, by `design-loop.md` "One capture script per round", with whatever
   headless browser or automation library the machine has. A machine with only an MCP browser
   opens the local files through it in one batched series of calls. Either way, every board is
   taken in one round trip.

5. **States the boards do not draw** (hover, focus, an open select) are asked of the
   canvas, as a new artboard in the fix pass, when a finding or a goal needs them.

## Contact sheets: the whole canvas at a glance

`render_canvas.py sheet`, given a round's `shots.json`, lays every shot out as labelled
tiles, twelve to a sheet.

- **Round 1** gets the full shots of every board, so nothing is judged
  from a tile alone, and the sheets beside them when the canvas has more than a dozen
  boards.
- **Scoped rounds** get the full shots of every board changed since the last round and
  every board an open finding cites, plus the sheets of the rest, for consistency across
  the whole canvas, by `design-loop.md` "Scoped rounds".

The critic may ask for any board in full through `missing`; that board's full shot goes
into the next round. Coverage stays the whole canvas each round; only the resolution of
the untouched boards drops.

## The clean step is the republish

A canvas is not code in a repo, so there is no commit. Each round's fixes are edited in
`<loop folder>/canvas/` and published back to the same canvas URL (the `Artifact` tool,
`url` set to the canvas). The republish is the round's clean step: a stop at any point
leaves the canvas as the last finished round published it. A generator the fix pass
writes (a script that emits the artboards) lives in `<loop folder>/tools/`, never in the
scratchpad.

## What a canvas cannot show

Some checks need a running interface. On a canvas they are reported as **"not reachable
on a canvas"**, never as a pass:

- the live keyboard walk: `Tab` order, focus moving into and out of a dialog, a focus trap;
- the accessibility tree: what a screen reader announces, live regions firing;
- behavior over time: loading, a transition, a reply streaming in.

What a picture and the artboard source do show is checked: contrast from the tokens, text
and target sizes, visible labels and focus styles that are drawn, semantics in the
`.dc.html`, reflow at 390 px. The unreached checks ride to the build as one line in the
report, with the goal or criterion each belongs to.
