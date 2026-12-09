# Propose the goals and ask once

Clarify reads this at step 4, before it proposes the goals, and at step 6, before it asks.
Bare `goal-loop.md` and `long-run.md` name the files in `<plugin-root>/references/`.

## Propose the goals

**Propose the goals**, in the form of `goal-loop.md` section 2: numbered `G1`, `G2`, …,
one `WHEN <case> THEN <observable outcome>` line each, with its check (a test, a
command and its output, a screenshot of a named state, or a cited source), and the
deferred ones with their grounds. A request, a brief or a spec that already states
WHEN/THEN criteria supplies the goals as written; add only what they leave out, and
mark what you added. Keep them few and load-bearing: a goal per point the work must
answer. A goal is **load-bearing** when its wrong outcome would contradict the `why`;
those go first. Add the standing goals of the kind of work: WCAG AA on an interface,
the review gate on a PR.

## Ask once

**Ask once.** For big work, write the file first, by "What the file holds" in `goals-doc.md` (when
`/ss:orchestrate` calls, the front folder is the file). One call of questions carries the goals
("Approve these goals" first, editable through the Other answer), the out of scope
list, the round cap when the request set none ("2 rounds (default)", "No limit", or
a number, by `goal-loop.md` section 3), and every gray area of what gets built that genuinely could go more than one
way, each with concrete options and your pick first, by `goal-loop.md` section 3 and
`<plugin-root>/references/long-run.md`. On the single call most expensive to get wrong, give the options without marking your
pick, so the answer is the person's own. A technical detail is the builder's and is not
asked, unless only the person can make it (a stack settled elsewhere, a contract another
system depends on). More than four questions go in calls in sequence, by `<plugin-root>/references/handoff-gate.md`.
When a caller has opening questions of its own, these join them
instead of opening a second round.
