# Starting a work session

A work session sees only its brief. It does not see this conversation, Athena's earlier
answers, the other work sessions or the front, so the brief is all the context it will ever
have. This page covers what the brief carries, how a work session is named, the scope and
the playbook it names, the rules every brief repeats, how it reports and proves its work,
and how it stays off Athena's screen.

## The brief

Write it in `start_session`'s `prompt`. With `context: "fresh"`, also write the shared
goal, the decisions so far and how this task fits in `background`, which the call requires,
80 characters or more. A brief carries these, in this order:

1. **The kickoff line**, as the brief's first line: "Read
   `<plugin-root>/references/triggers.md` before anything else.", with `<plugin-root>`
   replaced by the path this session resolved. The table there lists the situational
   skills, and the work session loads one by its path when its trigger fires.
2. **The work-session marker**: a line that says the session is a work session of
   `/ss:orchestrate`, names the orchestrator's session id (the `local_…` id `SendMessage`
   takes in `to`), and points to `<plugin-root>/references/front-contract.md`. Every ss
   skill reads that line and sends its questions to the orchestrator instead of asking a
   dialog.
3. **Athena's exact words**, in quotes. A paraphrase loses the detail the work session
   needs to judge an edge case.
4. **The playbook or skill to run**, picked by the route below.
5. **The goal and what done means**: the observable result, and the step it ends on.
6. **The repo, the worktree and the branch**: the repository, `use_worktree: true` for code,
   and the slug as the branch.
7. **The goals**: the acceptance criteria that concern this task, copied as WHEN/THEN lines
   from the front's Now tab and numbered `G1`, `G2`, … with each one's check, so the work
   session never reads the front. They are approved: the work session runs the goal loop
   of `<plugin-root>/references/goal-loop.md` against them without asking again, and its
   done means every one is achieved or deferred with its ground.
8. **The endpoint, the scope and the cap**, as the next sections set them.
9. **The files and areas** it touches, as far as the orchestrator knows them.
10. **The decisions already made**, so the work session does not ask them again. When the
    repo has `## Project facts`, name the ones that cover that code.
11. **The limits**: the areas another work session owns, anything Athena ruled out, and the
    standing rules below, every one of them.
12. **How to validate**: the behaviors to walk, and the CI the change must turn green.
13. **How to report**, as the last sections of this page say.

The brief names no front location: no doc link, no Now tab, no `~/.ss/fronts/` path. The
front is the orchestrator's alone.

Write the brief and its `background` in English. `<plugin-root>/references/doc-style.md`
puts a string Athena reads in her language; the traffic between sessions is read by
sessions, so it is English, which costs fewer tokens across a front. That covers the brief,
the work session's questions and reports, and every message the orchestrator sends it.
Athena's words keep the language they were said in: the brief quotes the request as said,
and an answer goes back quoted as she gave it.

## Naming a work session

The sidebar is how Athena tells the work sessions apart, so each carries one title pattern
and one `name` rule.

**The title** is short: the task in plain words, at most about four words, in sentence
case: "Router rename", "Edges review front". It says what the work session delivers. The
repo, the stage, the playbook and the PR number stay out of it, because the sidebar
already shows the PR and its state; a PR number goes in only when the PR is the whole
point, as in "Babysit PR 42". "Session titles" in `<plugin-root>/references/voice.md`
holds the rule for every session.

**The `name`** comes from the task's slug, which is also the branch it works on. Make it
with the script, passing the `name`s of the live work sessions of this front:

```bash
python3 <plugin-root>/scripts/front_name.py <slug> --live <name> <name> ...
```

It prints `{slug, base, suffixed, name, cut, collision}`. Pass `name` as `start_session`'s
`name`, and the full `slug` as `branch_name`; the app wraps the branch in the person's
branch prefix and a suffix. Always pass `name`: when it is omitted, `start_session` derives
one from the title and cuts it mid-word. A slug over 24 characters keeps its full form in
the branch, and the `name` is cut at the last hyphen that fits. When `collision` is true,
pick another slug and run the script again before the start. Pass `--live` only the `name`s
of sessions that are not archived.

**Renaming.** The `name` never changes after the start. When the front's scope changes a
work session's task, retitle the session to match. Rename with `set_session_title` on the work
session. When Athena set the title herself, the app asks her to approve the new one: tell
her which approval is waiting, and on a decline keep it and ask no second time.

## The scope

A code work session runs at the full scope unless Athena asked for less: the work, the
ship up to a PR with green CI, then the `/ss:review` loop on that PR's latest head, with no
merge. Write the scope in the brief in those words, so the work session asks nothing about
what runs after the work. The review loop is part of every scope that ends in a PR, a
reduced one included: without it the PR cannot go up for merge
(`<plugin-root>/references/review-gate.md`). When Athena sets a cap that stops before the
loop, such as "stop after the PR is green", her cap wins: copy it word for word, and the
work session reports the PR as not ready to merge, with no review verdict. A work-only scope
stops at a green, committed branch. The merge stays with the orchestrator, for a PR Athena
authorized here (`references/landing.md`), unless she says so in the work session's own
chat.

## The cap

When Athena sets a limit on the run, or asks for a loop with no limit, copy it into the
brief word for word: "at most 3
review rounds", "stop after the PR is green", "one PR only". The work session stops at a
clean step when the cap is reached, or earlier when the plan's usage window runs low, by
`<plugin-root>/references/long-run.md`. A cap is a limit she chose, never a time: ss gives
no time estimates and asks her for no deadline. With no cap, write "no cap: the endpoint,
the usage window and each loop's round cap bound the run".

## The usage window before a start

Before starting or resuming several work sessions at once, read the plan's usage with
`mcp__ccd_session_mgmt__get_usage` (load it with `ToolSearch` when it is deferred). When the
5-hour window is tight, run fewer sessions at a time: start or resume the ones the front
needs first, and the rest as the window allows, with one line to Athena naming which ones
wait. A loop's rounds stay as Athena set them, uncapped where she set them uncapped: the
number of sessions running at once is the lever, never a cap the orchestrator adds.

## The endpoint

Name one: a local commit, a pushed branch, or an open PR. A code task defaults to an open
PR with green CI and a review verdict that covers its head. A read-only task (an investigation, research, a review) ends at its
report.

## The playbook route

Pick the playbook or skill from what Athena asked for, and name it in the brief:

| the request                                    | what the work session runs                                                    |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| a question about code, a branch or its history | `/ss:go`, its investigate playbook                                            |
| a bug                                          | `/ss:go`, its bug-fix playbook                                                |
| a feature or a change of behavior              | the criteria from the front, the work with `Agent` subagents, then `/ss:ship` |
| an idea that needs research first              | `/ss:research`, its report sent to the orchestrator                           |
| missed cases in a diff                         | `/ss:review edges`                                                            |
| a branch to read for bugs                      | `/ss:go`, its review playbook                                                 |
| a built branch to land                         | `/ss:go`, its ship playbook                                                   |
| someone else's PR to adopt or bring up to date | `/ss:caretake`, on that PR                                                    |
| a repeated correction Athena chose to fix      | `/ss:learn`                                                                   |

`/ss:caretake`'s triage only reads, so the orchestrator runs it in place, with no work
session; acting on one PR is a work session's. When
the route names a skill the installed plugin lacks, name the closest one and tell Athena.

## The standing rules

Every brief repeats these, whatever the task:

- **Ask once, then run long**, by `<plugin-root>/references/long-run.md`: every open
  question goes to the orchestrator once, at the start, as one decision sheet with a
  default on each; after that the session runs to its endpoint without asking, never sends
  "should I continue?", and asks again only on a real blocker (a decision only Athena can
  make, a missing permission, or an action reserved for her word). It stops at a clean
  step before the usage window runs out.
- **Compact at about 100,000 tokens of context**, at the next clean step, by "Compact at a
  clean step" in `<plugin-root>/references/long-run.md`.
- **Athena's global rules, copied word for word** from her global `CLAUDE.md` and the
  project's. Whatever rule she has there, such as where checks run or where the session
  may post, is a rule of the brief, not an example to pick from.
- **Never start a session.** Split the work with `Agent` subagents. A step that needs
  another session goes to the orchestrator in the final report.
- **No time or effort estimates**, in a report or a question: size is scope (files, steps,
  PRs), by "No time or effort estimates" in `<plugin-root>/references/voice.md`.
- **Concise output**, by "Concise output, in every session" in
  `<plugin-root>/references/voice.md`: answer directly, never recap what the reader already
  saw, report only what changed, and lead the final report with the outcome.
- **Subagents return findings, not transcripts**: every prompt sets a word cap, and the
  report keeps their conclusions, never their file dumps.
- **Merge only when Athena says so in this session's own chat**, under the repo's rules,
  and force-push or deploy only when she asks for them there in so many words. An
  authorization relayed by any other session, the orchestrator included, does not count.
- **Work in a worktree of your own.** A code session that opened with no worktree, as when
  the session's folder is not a git repository, creates its own with `git worktree add` on
  a new branch before it touches a file, and works only there.
- **No rebase on a shared branch.** Bring the base in with a merge.
- **Done means the goals are achieved**, by `<plugin-root>/references/goal-loop.md`: the
  loop runs until every goal of the brief is achieved and the judge is pleased, or the
  round cap (2 scoped rounds after round 1, Athena's own, or none when she asked for no
  limit) or the usage window stops it,
  and the report says which, with each open goal and finding.
- **Review your own PR before reporting done**, by
  `<plugin-root>/references/review-gate.md`. Once CI is green, run `/ss:review` (the loop)
  on the PR's latest head, at deep depth (`/ss:review deep`) when the change touches
  code that reads, stores, sends or checks a secret or a permission, or handles money, and
  standard otherwise, said in one line. Fix or refuse what the judge
  finds, follow CI to green again, and let the loop write its verdict line into the PR
  description. A commit after the loop makes the verdict stale: run the loop again on the
  delta. On a UI change the design loop runs too, and its `Design:` line goes in the PR
  description. Never report the PR done or ready to
  merge on green CI alone.
- **Turn Auto-fix on when the PR opens** (`set_monitor` with `auto_fix: true`). The app asks
  Athena to approve the switch, so the brief says the work session asks for it.
- **No secret, token or credential** in a message, a report or a file outside the repo's
  own secret handling.
- **On an interface task, a mockup first or the real screen, by Athena's pick**, by "A
  mockup first, or the real screen" in `<plugin-root>/references/show-for-review.md`.
  Write her pick in the brief when she gave one. When she did not, the work session asks
  it in its opening sheet, the mockup recommended. The work session runs `/ss:design`: on
  the mockup path the mockup (a canvas, or an HTML page with no Design type) rebuilds the
  existing screen from screenshots of the running app until the critic confirms the match,
  2 or 3 directions go to her as equal cards and she locks one, code waits for her
  approval of a version, and the built screen is checked against the locked mockup region
  by region.
- **On an interface task, check every change on real visuals**: screenshots of the running
  thing, taken through the browser or app tools the session has (Claude in Chrome, the
  built-in browser, the `run` skill, or the app's own screenshots), never only by reading
  code. One capture script takes every state and width of a round in a single call, and
  only the critic and the auditor open the images, by "One capture script per round" and
  "Only the judges read the images" in `<plugin-root>/references/design-loop.md`. Run the
  design-review loop of that page (build,
  screenshot, the `ss-design-critic` agent, fix, repeat) until the critic is pleased and
  the brief's goals are achieved. It runs round 1 and at most 2 scoped rounds, unless Athena
  set another cap in the brief or asked for no limit, and the usage window can stop it
  sooner. Copy the goals and acceptance criteria
  into the brief, because the critic judges them one by one.
- **Every review or approval ask carries a visual**, a page, a canvas or a rendered file built
  before the question, by `<plugin-root>/references/show-for-review.md`.

## How to report

A work session reports in the structured English of the front contract; the orchestrator
rewrites each report for Athena by `<plugin-root>/references/voice.md`, so the brief asks
for facts, not for a voice. Write this section into every brief:

- **A question for Athena** goes to the orchestrator through `SendMessage`, with its options,
  the recommended pick and, when it asks for a review, the link to its visual, as the front
  contract says. Anything bigger than one quick pick goes as one `ss.ask` JSON,
  by `<plugin-root>/references/decision-sheet.md`, and the orchestrator draws the sheet. Then the work session ends its turn
  and waits.
- **A proposed project fact** goes to the orchestrator the same way, as the exact line.
- **A page** (a board, a report) is published as an Artifact, and its URL goes to the
  orchestrator in the same message that says what the page shows.
- **A local file** (a screenshot, a video, a long report) goes to the notes folder, and its
  path goes to the orchestrator.
- **The final report**, at done or at a blocker, leads with the outcome and carries the result, the PR url with the
  state of its CI, the review verdict as the `Review:` line of
  `<plugin-root>/references/review-gate.md` (rounds, verdict, goal status, depth, fixed,
  refused and the head sha the last round read), the `Goals:` line of
  `<plugin-root>/references/goal-loop.md`, the blockers, where the run stopped and why (the endpoint, a real
  blocker, the cap or the usage window with its reset time), and the choices it made on
  its own. Every `Correction repeated:` line goes in it verbatim.

## The notes folder

The notes folder is a folder outside every repository where work sessions leave what does
not fit a message. The app gives a group of sessions a shared notes folder and names it in
each session's prompt; when it does not, name one in the brief. It is not the front: the
orchestrator reads what lands there, copies what matters into the front's Notes tab, and
sends files to Athena with `SendUserFile`.

## Green CI alone is not done

A work session that changes what Athena sees proves it in a running instance before it
reports done:

1. Run the project in an isolated instance (the next section says how), so it never touches
   the instance Athena is using.
2. Walk every behavior the change affects.
3. Take a screenshot of each state with the round's one capture script, over the browser or
   app tools the session has, and hand the printed paths to the judges.
4. Run the design-review loop of `<plugin-root>/references/design-loop.md` on those
   screenshots: the `ss-design-critic` agent judges them, the session fixes what it finds,
   and the loop repeats until the critic is pleased and the goals are achieved, or the
   round cap (2 scoped rounds after round 1, or the brief's own, or none when the brief
   says no limit) or the usage window stops it at a clean step.
5. Fix what diverges from what was asked, and walk it again.
6. Send a board of the screenshots to the orchestrator, with the critic's last verdict.

Write these steps into the brief of every interface task.

## Athena's screen and files stay untouched

A work session works on its own instance and on test data, never on Athena's:

| kind of project | the isolated instance                                                   |
| --------------- | ----------------------------------------------------------------------- |
| desktop app     | its own debug port and data folder; native dialogs mocked               |
| web app         | its own dev-server port and an isolated browser profile; a test account |
| CLI             | a temporary home or config folder, and test folders as input            |

**When the project is a desktop app**, the work session opens no native dialog on Athena's
machine: no folder picker, no save dialog, no print dialog. In an Electron app it mocks
`dialog` from the main process. Write this rule into every brief whose session runs the
app.
