# The report and the edge cases

Step 8 of `/ss:design` reads this page for what the report holds, and any step reads
the edge cases table when one of its rows applies.

## The report

By `design-loop.md` "Report", plus what this skill adds:

- **The banner**, first, when any part of the loop ran degraded, by `create.md` "The
  surface".
- **The verdicts** of the last round: `pleased`, `goals_achieved` with each goal's status,
  and `WCAG AA: pass | fail | partial` with the count per priority, the critic's last verdict
  word (`recapture`, `fix` or `ship`), and the checks script's counts per rule. How many
  rounds ran, and why the loop stopped.
- **The direction** in create mode: the cards dealt, the one locked, and the mockup's URL.
- **The region table** on a build against its mockup: each region `match`, `missing` or
  `contradicted`, with its two crops, by `create.md` "Build and compare".
- **The trend**: open findings per round, by severity, first to last, and each round's
  fix groups (at most 8 a round) and how many groups rode to the next.
- **Carried to the build**: the build-only goals and the checks not reachable on a canvas,
  each with its ground.
- **A board of the screenshots**, by `<plugin-root>/references/show-for-review.md`: the
  before next to the after when fixes ran; in critique with no fixes, each finding pinned to
  its screenshot.
- **What is still open**: one line per finding with its source and severity. In critique
  with no fixes, every finding, ranked: Critical and High first, each with a concrete fix.
- **The refusals**: every row of `refusals.md`, with its quoted reason.
- **The UI references**: the source line, then each reference with why it fits and its
  link. A finding that rests on a reference carries that reference's link beside it, and
  the board shows the reference next to the screen it judges.
- **Decided on my own**, one line each, by `long-run.md`.
- **The loop folder's path**, where the screenshots, the state, `context.md` and
  `refusals.md` stay.
- **The `Design:` line**, on a UI PR, for its description, by
  `<plugin-root>/references/review-gate.md`.

## Edge cases

| WHEN                                          | THEN                                                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| no tool can render the target                 | the banner; the accessibility pass runs on the source; nothing is called a visual check              |
| the account has no Design type                | an HTML mockup page, under the banner, by `create.md` "The surface"                                  |
| none of the dealt directions fits             | deal again once with the person's words quoted; a second miss is a goals question for `/ss:clarify`  |
| the critic says `recapture` twice on a shot   | the banner names the capture; the report says that screen was not judged                             |
| the target needs a login                      | ask once for the access, as a real blocker; never invent or store credentials                        |
| the request names a branch or a diff          | it is a review: say so and point to `/ss:review`, whose design and a11y fronts run on the diff       |
| asked outside a git repository                | a URL, screenshots or a canvas need no repo; code cannot be fixed, so code targets run critique only |
| the target is someone else's site             | critique only, said in one line                                                                      |
| `Agent` cannot dispatch `ss:ss-design-critic` | the fallback in `design-loop.md` "Dispatch the critic", under the banner                             |
| a fix for one finding breaks another goal     | revert it, refuse the finding in `refusals.md` with that goal quoted, and keep going                 |
| the critic contradicts the design source      | the design source wins; refuse the finding in `refusals.md` with the source quoted                   |
| a finding comes back after its second fix     | `attack-the-premise` fires, by `<plugin-root>/references/triggers.md`; fix it at its cause           |
| the usage window runs low mid round           | finish the edit in hand, commit or republish, report with the reset time                             |
| the session restarts mid loop                 | read `state.json`; resume each unfinished agent with `SendMessage` to its id; retake missing shots   |
| `Agent` cannot dispatch `ss:ss-a11y-auditor`  | a `general-purpose` subagent opened with the agent file's body, as for the critic, under the banner  |
| a canvas board is not static                  | the banner names it; judged on the closest real visual; never reported as rendered                   |
