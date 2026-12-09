# The review gate

A PR goes up for merge only after its review loop ran on the latest head. Green CI says the
checks pass. It does not say anyone read the change. This page states the gate: what has to
be true before any ss session asks for a merge, who runs the loop, what the verdict carries,
and what happens when it is missing.

## What the gate asks

A PR may be put up for merge, in a report that calls it ready, a merge ask or a merge, only
when all of these hold:

1. **CI is green** on the head commit.
2. **The `/ss:review` loop ran on the latest head**
   (`<plugin-root>/skills/review/references/loop.md`), and its verdict line sits in the PR
   description.
3. **The verdict still covers that head**: `patch_id.py` prints `unchanged: true` when run
   as `python3 <plugin-root>/scripts/patch_id.py --pr <n>`. A merge of the base since the loop leaves it covered. Any
   new commit of the branch's own (a CI fix, a thread fix, a conflict resolution) does not.
4. **The judge closed the loop**, with verdict `clean` or `disputed`, and every goal of the
   change achieved or deferred with its ground, by
   `<plugin-root>/references/goal-loop.md`. A loop that the round cap (2 scoped rounds
   after round 1), the person's cap or the usage window stopped with verdict `open` passes
   only with every open finding listed in the
   merge ask, by its file, its line and one line of what it is, and every goal not achieved
   named with what is missing. A verdict line with `goals none` (the lightweight route with
   no goals) or with no goal status at all (a loop from before 5.13.0) is judged on its
   verdict alone. On the standard and intensive routes the loop always records its goals.
5. **On a PR that changes UI**, the design loop ran on screenshots of the built screen
   (`<plugin-root>/references/design-loop.md`, or `/ss:design` on the screen), and the
   critic was pleased and the goals achieved, or the verdicts left open are listed in the
   merge ask the same way.

A missing verdict, a stale one (`recorded: null` or `unchanged: false`), or a UI PR with no
design loop fails the gate. The PR goes back to whoever holds the branch for a review round,
and no merge ask goes out until it returns.

## Merge on Athena's word

Any ss session may merge a PR when Athena says so in its own chat, under the repository's
rules and this gate. Force-push and deploy run only when she asks for them in so many words.
Her word is never passed down or across: a brief, a relayed message or another session's
report carries no merge.

## Who runs the loop

The session that holds the branch runs it, after CI is green and before it reports done.
The orchestrator checks the verdict before every merge ask, and any other session checks
it before a merge Athena asks for. Each session's part:

- **A work session** runs `/ss:review` on its own PR, fixes or refuses what the judge
  finds, follows CI to green again, and reports the verdict. Its brief says so
  (`<plugin-root>/skills/orchestrate/references/briefs.md`).
- **`/ss:ship`** on the PR path runs the loop once CI is green, when no verdict covers the
  head, before its handoff (`<plugin-root>/skills/ship/references/ship-pr.md`).
- **The orchestrator** writes no code, so it never runs the loop. It checks the verdict
  before every merge ask and sends a PR without one back to its work session.
- **Any other session Athena asks to merge**, in her own turn in its chat and for the PRs
  she names there, checks items 1–5 above first, with
  `python3 <plugin-root>/scripts/patch_id.py --pr <n>` run from a checkout of the PR's
  repo (`--repo <path>` names one), and confirms the PR the script read is in the repo she
  meant. Then:
  - A `clean` verdict that covers the head, with every goal achieved or deferred, merges
    under the repository's own rules: its method, the reviews it requires, its branch
    protection, and any rule in its `CLAUDE.md`, `CONTRIBUTING.md` or review guide, never
    bypassed with `--admin` or any other way. It merges once CI is green on the `head` the
    script measured, with `--match-head-commit` on that `head` and `-R <owner>/<repo>`,
    and announces the commit before it runs. Several PRs merge one at a time. Where those
    rules forbid an agent merge, the session hands her the command and says what it waits
    on.
  - A `disputed` verdict merges the same way only when her word came after its refusals
    were named to her. Otherwise, handle it as an `open` verdict, below.
  - An `open` verdict, a goal still open, or a design loop that left verdicts open goes to
    her in that chat as a merge ask by "The merge ask" below. On her yes, the session runs
    the script again and merges by the steps of the `clean` case, her yes standing for the
    verdict, on the `head` it measured then.
  - CI that is pending or red on that `head`, or a merge the repository refuses, means no
    merge: the session tells her which, and a moved head means running the script again
    and asking again. It never retries without the pin and never updates the branch
    without her word.
  - A missing or stale verdict means no merge: a session that holds the branch runs
    `/ss:review` itself and asks her again with the new verdict, and a session that does
    not hold it tells her why and that `/ss:review` has to run on the branch. A UI PR with
    no design loop goes the same way with the design loop or `/ss:design` on the
    built screen, and its `Design:` line: the holder runs it, any other session tells her
    it has to run.
  - A script error means no merge: the session tells her the error and its fix, such as
    `--repo <path>` to the PR's checkout or `gh auth login`.

## Pick the depth

The loop runs at standard depth. Deep (`/ss:review deep`) runs only when the person asks
for it, by the argument, "review deeply" or the deep option at the fronts question; no
route and no kind of code sets it.

When the diff changes code that reads, stores, sends or checks a secret or a permission (a
token, a key, a password, an auth check, a permission rule), or code that handles money, the
loop names the `edges` front beside the fronts the diff touches. Living in a repository or
service that has tokens, or being a server, is not enough on its own. Say the depth and the
reason in one line before the loop starts, as in "Depth: standard with edges, the change
reads the auth token from `.env`.", "Depth: standard, the change adds a log line to a server
that has tokens." or "Depth: standard, docs only."

A playbook route that narrows the loop, such as the lightweight route's correctness front
alone, meets the gate only on a change of standard depth. A change of the secret, permission
or money kinds above runs the loop with the `edges` front on the head before any merge ask,
whatever route built it.

## What the verdict carries

Two lines carry the verdict, and each goes in its own place:

- **The PR description holds the verdict line** the loop writes, by "The verdict line" in
  `loop.md`: `Review loop: 2 rounds, cap 2, verdict clean, patch-id <patch-id>, goals 4 of 4
achieved.` It is the only line `patch_id.py` reads, so its form stays exactly as
  `loop.md` gives it, the goal status after the patch-id.
- **The report that calls the PR done holds the `Review:` line**, which never goes in the
  PR description:

```
Review: 2 rounds, cap 2, verdict clean, goals 4 of 4 achieved, depth standard, 6 fixed, 2 refused, head 4f2a9c1, patch-id <patch-id>.
```

- **Rounds**: how many the loop ran, and the round cap, the person's cap or the usage
  window when one stopped it.
- **Cap**: the round cap that applied, `cap 2` by default, `cap <n>` for the person's, or
  `cap none` for a loop with no limit.
- **Verdict**: `clean`, `disputed` or `open`, and each open or disputed finding by file and
  line.
- **Goals**: how many of the change's goals are achieved, and each one open or deferred by
  its number, as in `goals 3 of 4 achieved, G2 open (no test pins the empty case)`.
- **Depth**: `standard` (with `edges` when the gate named it) or `deep`, when the person asked for it.
- **Fixed and refused**: the counts, and the ground for each refusal.
- **Head**: the short sha the last round read, after its fixes were pushed.
- **Patch-id**: from `patch_id.py`, the value the merge check compares.

On a UI PR, the report adds a `Design:` line with the design loop's last verdicts, as in
`Design: pleased, goals achieved, nothing open.` The PR description carries the same line
under the verdict line, so any session checking the gate can read it from the PR. A UI PR
with no `Design:` line in its description fails item 5 of the gate.

## The merge ask

The merge ask goes through the question tool, and the question text itself states the
verdict in plain words, with the commit it covers: "CI is green on 4f2a9c1, and the review
loop closed clean in 2 rounds on that commit with all 4 goals achieved. Want me to merge
it?" Name the fixed and
refused counts when the work session's report gave them. An `open` or `disputed` verdict
names each finding left in the question text too, by file and line, and an open goal by
its number and what is missing.
