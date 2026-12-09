# The design contract: DESIGN.md and its surface sections

When the project has no design system (no token source the build reads and no visual
direction, by `<plugin-root>/skills/review/references/front-design.md` §1), `/ss:design`
offers to write one small contract before the first direction, so every board, every round
and the build draw from the same named values. The opening questions ask it, "Write a design
contract (DESIGN.md) first?", yes first and recommended, unless the request already
settled it. In critique mode it is offered at the gate, never written unasked.

## Where it lives

One file, `DESIGN.md` at the repo root: the whole product's contract first, then one
`## Surface: <name>` section per surface that differs (a dense admin table, a marketing
page). A surface section holds only what changes against the rest of the file, and wins
where both speak for that surface. Keeping the overrides in the same file means one place
to read and one `--tokens` to pass; a `design/<surface>.md` stays what it already is, a
branch's visual direction, not part of the contract.

The root `DESIGN.md` is rung 2 of `front-design.md` §1, so `/ss:review`'s design front, the
design system pass and the critic read it too. On code, the contract is committed on the work
branch with the first fix or build commit. On a canvas or a mockup with no repo, it lives in
the loop folder and goes on a "Contract" board.

## What it holds

Taken from the app as it is (`context.md`, the computed styles of the running screens),
never invented when the app already decides it:

- **Colors by role**: every color named by what it does, with its value and the pairs it
  must pass WCAG AA with.

  | role       | value     | used for                     | AA with              |
  | ---------- | --------- | ---------------------------- | -------------------- |
  | surface    | `#FFFFFF` | page and card background     | text, text-muted     |
  | text       | `#1A1D21` | body copy, headings          | surface, surface-alt |
  | text-muted | `#5C6470` | secondary copy, captions     | surface              |
  | accent     | `#2F5BEA` | primary action, links, focus | surface              |
  | danger     | `#C62828` | destructive action, errors   | surface              |

- **Type**: the scale (sizes and weights, with the role of each), the families, the line
  heights; the smallest size any text may take.
- **Spacing**: the step scale (4 or 8 based) and which step each relation uses.
- **Shape and depth**: one radius family, one shadow family.
- **Components**: the app's own components to use for each job, with their paths.
- **States**: how hover, focus, disabled, error, empty and loading look.
- **Refused defaults**: the generic choices this product does not make (a gradient for no
  reason, emoji as icons), each with why.

## How it is used

- The directions and the design draw only from its values; a value the contract lacks is
  added to it first, with its role, never used raw.
- `<plugin-root>/scripts/design_checks.py` takes it with `--tokens DESIGN.md`, plus
  `--surface <name>` on a screen that has a surface section, so only that section's values
  join the base ones (another surface's override never reads as a token here): every
  painted color or font size off it is a `drift` finding.
- The critic gets it among the design sources, by `design-loop.md` "Dispatch the critic".
- A change to it during the loop is a change to every screen that uses the value, so the
  next round captures all of them in full.
