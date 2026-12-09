# design

Design a screen or judge one, always on real visuals: create mode designs a new screen or a change on a canvas (an HTML mockup when there is none) and builds it; critique mode judges a page, an app, a mockup, a canvas or a folder of UI code with no diff, with an accessibility check in every round.

## Steps

1. Name the target, the mode and the goals: what the screen is, what it should let a user do, and whether the person asked to design it or to judge it (critique, review, audit, a11y, WCAG, contrast), and in critique whether they asked for fixes.
2. Run `design` on it: `/ss:design` (or `/ss:design critique`), which reads the codebase, asks once for what is open, deals the directions in create mode, then runs the design-review loop until the critic says `ship`, the goals are achieved and no accessibility or checks finding is open.
3. Report the verdicts, the board of screenshots, the region table of a build, the refusals and what is still open, with what it decided on its own.

## Route

The route never shortens the loop: it runs until the verdicts hold, the round cap (2 scoped rounds by default, a number the person set, or none when they asked for no limit), or the usage window. It decides what follows the fixes or the build:

| Route       | After the loop                                       |
| ----------- | ---------------------------------------------------- |
| lightweight | the commits stay on the branch                       |
| standard    | `/ss:review` in its default loop over the commits    |
| intensive   | `/ss:review` with its `edges` front over the commits |

The goals are the design loop's, by `<plugin-root>/references/design-loop.md`, which runs `<plugin-root>/references/goal-loop.md` on an interface: proposed and approved once in the opening questions, WCAG AA always among them.

## Endpoint

Critique with no fixes: the report. Create mode or critique with fixes: the commits on the branch, or the approved mockup on the mockup path until it is built. Shipping them is the `ship` playbook, offered at the close.
