# The goals file: when, what it holds, and how to write it

Clarify reads this at step 4, to check the file threshold, and at step 6, to write the file
before the questions. `/ss:orchestrate` calls land in "The front, when `/ss:orchestrate`
calls". Bare `goal-loop.md`, `front-doc.md` and `front-contract.md` name the files in
`<plugin-root>/references/`.

## Contents

- Questions or a file
- When the goals get a file
- What the file holds
- The front, when `/ss:orchestrate` calls
- When the person asks for a doc

## Questions or a file

The goals are approved through the question tool, by
`<plugin-root>/references/handoff-gate.md`. For big work, clarify writes them into a local
file first, `~/.ss/runs/<slug>/goals.md` (the loop folder, by `goal-loop.md` section 9), and
the question carries the goals in full, so the person answers from the dialog. The file is
the run's working memory: no skill creates a Claude Docs doc or an Artifact page on its own.

## When the goals get a file

Write the goals into the file when **any** of these holds (when `/ss:orchestrate` calls, the
front is that file, by "The front, when `/ss:orchestrate` calls"):

- **The work spans several PRs, repos or fronts.**
- **Other people will read it**: a proposal, a spec for the team.
- **The person will come back to it across several sessions**, to check where the work
  stands.
- **The goals and their context do not fit in one question.**

Otherwise the goals go in the question itself, in chat.
Check the threshold once the goals are drafted (step 4), and again when the work re-sizes.
The test counts PRs, repos, readers, sessions and goals, never hours or days of work.

## What the file holds

The file starts with `# ss goals · <subject>`, the subject in two to five words of the
request, then these sections, in this order:

```markdown
# ss goals · <subject>

## Goal

"<the person's request, in their own words>"

## Goals

- G1 WHEN <case> THEN <observable outcome> · check: <test, command, screenshot or source> · status: open
- G2 WHEN <case> THEN <observable outcome> · check: <...> · status: open

## Out of scope

- <a hard line, or an idea parked for later>

## Open decisions

- <the decision> · options: <a>, <b> · default: <a>

## Decisions

- <a business rule or a call closed with the person, in the words of the product>

## Work, in order

1. <foundation step>

## Attention points

- <a technical risk, and where it lives in the code>

## PRs and commits

- <PR, branch or commit link> · <what it carries> · <open, merged>
```

`## Goal`, `## Goals` and `## PRs and commits` are always there; the other sections appear
only when they carry something. The sections they share with the goals block in `goals-block.md` mean
the same there.

- **Status** starts as `open`. The goal loop updates it each round, with the values in
  "Goals that live in a file" in `<plugin-root>/references/goal-loop.md`.
- **Open decisions are asked in chat too.** The questions that follow carry
  "Approve these goals" first and every open decision, so the person answers in one place.
  Each answer moves from `## Open decisions` to `## Decisions` in the file.
- **`## PRs and commits` starts empty**, and the session that builds adds each PR, branch
  or commit as it lands.
- Write no secret, token or credential into it.

In a work session, which has no chat with the person, the path goes to the orchestrator
with one line on what the file holds, by `<plugin-root>/references/front-contract.md`.

## The front, when `/ss:orchestrate` calls

A front's goals live in its front folder (`<plugin-root>/references/front-doc.md`), and
clarify creates it. When `/ss:orchestrate` calls clarify to open a front:

1. **Pick the slug**, by "Pick a slug no home holds" in `front-doc.md`.
2. **Create the front** as a file front, by "Open a file front" in `front-doc.md`, pointer
   included. A doc front opens only when the person asks for one.
3. **Write the opening sections** of `NOW.md`: `## Goal` in the person's words, the approved
   goals as `## Acceptance criteria`, and `## Out of scope`. Each decision closed in the
   ask goes to `LOG.md` as a dated entry with the person's words.

From there `/ss:orchestrate` keeps the front's running state up to date, and no goals file
is made: the front and a goals file stay distinct, the goals file being for work outside a
front.

## When the person asks for a doc

A Claude Docs doc or an Artifact page is made when the person asks for one, or when the
decision is visual (a canvas, a side-by-side comparison of screens), by
`<plugin-root>/references/show-for-review.md`. Then the question points to it. For goals, load
the Docs tools with `ToolSearch` (bare names `create`, `batch`, `update`, `read`, `guide`),
call `guide` with `topic.instructions`, create the doc with the sections above, titled
`ss goals · <subject>`, keep it private, open it in the chat with the `Artifact` tool's
`open` action, and record its URL as `goals_doc` in `state.json`. The loop then reads and
updates the doc in place of the file.
