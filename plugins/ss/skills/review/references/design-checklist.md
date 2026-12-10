# Design checklist

The canonical design-system pass over the UI a branch changed, the single source of
truth behind `/ss:review`'s design front, so a surface is judged identically on every
run. **Conformance and consistency only**: whether the UI works for everyone is the
a11y front, and whether the code around it is clean is the quality front.

**The citation rule does the most work here.** Every finding names the source it
deviates from: the token file and line, the component's path, the states a component
documents, or the branch's own visual direction. A deviation with no source to cite is
an opinion, and it is dropped, not reported. The sources and their resolution order are
`front-design.md`'s.

**Scope rule:** only what this branch added or changed. Drift in lines the branch never
touched is one closing line of existing debt, never an item to fix here.

## The five criteria

- **Tokens**: a raw value where a token exists. A hex or `rgb()` where the palette has
  the color, a pixel count where the spacing scale has the step, a font size or weight
  off the type scale, a radius, shadow, or duration the tokens already name. The
  finding cites the token that should be there. A raw value with **no** token covering
  it is not a finding; note the gap once at the end, it is the design system's debt,
  not the diff's.
- **Components**: a rebuild of something the DS ships. A local button, dialog, input,
  badge, or card that duplicates an existing component (search the component source
  before concluding it does not exist); a DS component bent past its API, styles
  overridden until it is a fork wearing the component's name; a variant invented
  inline when the component already offers one.
- **States**: interaction built without the states its component documents. The DS
  component or the visual direction names hover, focus, active, disabled, loading,
  empty, or error for this kind of element, and the diff ships the element without
  them. Cite where the states are documented; the focus ring's visibility and keyboard
  reach stay with the a11y front. A destructive action the diff adds with no confirm or
  undo, where the DS or the direction documents one, is a missing state too.
- **Consistency**: the same thing done two ways inside the diff, two spacings for the
  same gap, two greys for the same role, a heading level chosen for its size, a color
  token used outside the role its name gives it (the accent on an element that is neither
  the primary action nor the current item, a danger color on a neutral state); and,
  when the branch has a visual direction (the root `DESIGN.md`, `design/<surface>.md` or a path the brief
  names), the built surface drifting from the hierarchy and components that direction
  states.
- **Sizing and placement**: what the diff itself sets against what a source names. A
  primary action given a smaller size variant than the secondary ones beside it, a hit
  area below the minimum size the tokens or the direction set, or an action the diff
  moves away from the object it acts on when the direction places it there (inline on
  the row, in the pane header). Cite the variant, the token or the direction's section.
  Whether empty space has a purpose, whether another pattern fits the content better,
  whether the screen has one focal point and how many steps a task costs show only on the
  rendered screen: the critic pass judges them, along with sizing and placement where no
  source names them.

## Priorities

Exactly one per finding:

- **High**: the source explicitly forbids it, or the diff ships a second source of
  truth, a rebuilt component, a shadow palette.
- **Medium**: a raw value where a token exists, a missing documented state, a DS
  component bent past its API.
- **Low**: drift inside a scale that still reads fine, a neighboring token where
  another was intended, and in-diff inconsistencies with no user-visible cost yet.

## What this checklist is not

- Contrast ratios, accessible names, keyboard, and focus order: the a11y front
  (`front-a11y.md`), even when the failing value is a color. A color that breaks the
  palette is a design finding here even when its contrast passes there.
- Reuse of generic code (helpers, hooks, utilities): the quality front. When the
  duplicate is a DS component, the finding is this front's, cited against the
  component it rebuilds.
- Copy, voice, and tone: out of the static finder's reach. The critic pass
  (`front-design.md`, `ss-design-critic`) judges copy on the rendered screens, along with
  the tasks a user walks and the craft of each screen: color, use of space, component
  sizing, action placement, pattern fit, hierarchy, interaction cost, feedback, imagery
  and clutter among it.
