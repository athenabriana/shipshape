# Companion

A personal assistant on Telegram. A bot you create talks to you from your phone; a program
on your machine answers through the
[Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview), with a persona and
permissions written in code. It runs straight from GitHub with `bunx`, with no clone, no
plugin to install and no Claude Code session to keep open.

It keeps track of your Claude Code sessions for you: it reads what each one is doing,
talks to them, brings you their questions word for word and sends your answers back,
watches your PRs and pings you only when something needs you, and merges a PR on your word
behind Ship Shape's review gate and a confirm tap.

It started as the official Telegram channel plugin (Apache-2.0). `NOTICE` says where it came
from, and `UPSTREAM.md` lists what changed and how to pull upstream fixes.

## How it works

`start` runs `server.ts`, a long-running program. It polls Telegram (pairing, the allowlist, the
stale-poller guard and token redaction work as upstream), and for each message from its
owner, in a direct chat, it runs one Agent SDK conversation:

- **One owner.** The agent acts with your permissions, so it answers one person: the only
  one on the allowlist, or `COMPANION_OWNER_ID` when more are paired. Anyone else
  allowlisted gets one line saying so; group chats never reach it.
- **One session per chat.** The chat's session id is kept in `sessions.json` in the state
  folder and resumed on the next message, so the conversation carries across restarts. A
  session idle for `COMPANION_SESSION_IDLE_DAYS` (7) or grown past
  `COMPANION_SESSION_MAX_MB` (8) starts fresh; the memory folder carries what matters.
  `/nova` starts a fresh one by hand, and `/stop` ends what the agent is doing. Messages
  sent while it is answering are answered together, in the next turn.
- **The persona is the system prompt.** `persona.md` is appended to Claude Code's own
  system prompt, not recorded once, so a change reaches a resumed session too: warm, short
  answers in Portuguese, no offers to look, no time estimates.
- **Replies come back as before.** The final answer goes through the same Markdown, SVG and
  chunking code the channel used. The agent also has the Telegram tools in-process
  (`reply`, `notify`, `react`, `edit_message`, `download_attachment`) for progress notes,
  drawings and pings. Voice notes are transcribed first, as before.
- **The scripts run from a folder of its own.** The persona and the Python scripts the
  agent and the watch run are written on start to
  `~/.local/share/companion/runtime/<version>/` (mode `700`), where `python3` can run them.
- **The watch runs inside the service.** `scripts/watch.py` runs as a child process,
  restarted when it ends, so nothing needs re-arming after a restart. It is the cheap
  check: the model is called only when it prints a change, in a turn of its own, at most
  `COMPANION_WATCH_DAILY_CAP` (24) times a day. The agent pings you with `notify` only when
  an event needs you, and a watch that cannot run tells you once.
- **Messages to your sessions go one way.** The agent sends with `SendMessage`, but it runs
  one turn at a time, so a session's reply does not come back into its conversation: it
  reads the reply later from the session itself (its `sessions` tool, with the session's ref).
- **Your settings stay out.** The agent loads no `~/.claude` settings, CLAUDE.md or plugins
  (`settingSources: []`). Its working folder is `~/.local/share/companion/`, and its memory
  is the `memory/` folder there.

## Permissions, in code

`permissions.ts` decides every tool call, from a `PreToolUse` hook that sees each one
whatever the mode, and again in `canUseTool`. No tool is pre-approved in `allowedTools`,
since an auto-approved tool never reaches `canUseTool`, and the agent has only the built-in
tools it needs. The secret paths are Claude Code deny rules too, written from the home
folder, each folder of your repositories and its runtime folder, so a `Grep` over a folder
skips them.

| kind    | what                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| allowed | `Read`, `Grep` and `Glob` under `~/Workspaces` (or `COMPANION_REPOS`), its runtime and its own folders; `git log/status/diff/show` and the other read-only git commands in your repositories; through its `github` tool, which the service runs with your gh login: `gh pr view/list/checks/diff/status`, `gh run view/list`, `gh search`, `gh issue view/list/status`, `gh repo view`, `gh release view/list`, `gh workflow view/list`, read-only `gh api` (a plain GET, or GraphQL with the query inline); its `sessions` and `review_gate` tools; its Telegram tools (a file attached from where it may read; in a watch turn only `notify`, plain `github` reads, `sessions` and `review_gate`); `ListAgents`; `SendMessage` in a turn you typed when it speaks of no merge, push, deploy, approval, reset or secret (otherwise it asks); Markdown notes in its memory folder (asked for in a turn you did not type) |
| denied  | the state folder (tokens, `access.json`, `sessions.json`), secret files anywhere (`.env*`, `.npmrc`, `.netrc`, keys, `credentials`, `*secrets.*`, `.git/config`), SSH, cloud, `gh` and Claude credentials, session `.key` files, raw transcripts, `/proc`, printing the environment (a gh `--jq` or `--template` filter included); `gh` in its own shell, which has no GitHub login; `gh api` mutations, headers or debug output, a GraphQL query read from a file, `--hostname`, `gh auth`, approving a review; every git write, force pushes included, and git flags that run or read outside the repository; a merge in any form but the gate's, `--admin` and `--auto` included; deploys; nested shells and interpreters (`bash -c`, `xargs`, `eval`, `python -c`); any write outside its memory folder, a shell redirect included                                                                                   |
| asks    | everything else, a shell `cat`, `grep` or `find` included: a button on Telegram, **Ver mais** shows the command, and no answer within `COMPANION_ASK_TIMEOUT_SEC` (600 by default) denies. So do a tap after that deadline (the laptop slept), a message you send meanwhile, `/stop` and a restart                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

A command with a pipe, a chain, a variable or a substitution is never allowed on its own:
it asks, after the deny checks ran on the whole text.

**Merges.** The agent merges only through its `merge` tool, with the parts of the exact command `merge_gate.py` prints. The
service then runs the gate again, for that PR's head: CI green, the repository's rules
clear, a `Review loop:` verdict that still covers the head. Only when it passes, and every
message of the turn was one you typed (not a voice note, not a forward, not a watch
event), does the confirm button reach you. Your tap is the second yes; a typed "yes" does
not stand for it. The gate lists the PR's changed files, and a PR that changes a user
interface file (components, pages, styles, markup) needs the design loop's `Design:` line in
its description, or the gate refuses it.

## Install

You need [Bun](https://bun.sh) (1.4 or later); Claude Code for `configure claude
--setup-token` (the service itself runs the Agent SDK's own Claude Code, unless
`COMPANION_CLAUDE_PATH` names another); and `gh`, `python3` and `git` for the watch, the
merge gate and the agent's reads. Merging also needs Ship Shape's `patch_id.py`: install the
`ss@shipshape` plugin, or set `COMPANION_SS_ROOT` to a clone's `plugins/ss`. Nothing else
to install: every command below runs the companion straight from this repository.

```bash
bunx github:athenabriana/shipshape --help
```

`bunx` downloads the repository at the newest commit of its default branch, installs its
dependencies, and runs the root package's `bin` (`apps/companion/cli.ts`). It keeps that
install in `/tmp/bunx-<your uid>-shipshape@github@<hash>`, with a lockfile pinned to the
commit it fetched, and later runs reuse it without asking GitHub again (measured with Bun
1.4.2; Bun's `bunx` page covers npm packages, not GitHub ones). So an update arrives when
that folder goes: a reboot that clears `/tmp`, or by hand:

```bash
rm -rf /tmp/bunx-$(id -u)-shipshape@github@*
```

To run one exact version, name its commit (`bunx github:athenabriana/shipshape#<sha> start`):
each spec gets a folder of its own. Nothing secret is ever written into that folder: the
tokens and the access list live in `~/.local/state/companion-telegram/`, and the agent's
files in `~/.local/share/companion/`.

On a machine other people log in to, that `/tmp` folder's name is predictable, and the
commands that handle tokens (`configure`, `start`) would run whatever sits in it: there, run
from a clone instead.

From a clone, the same commands run with `bun run companion`:

```bash
git clone https://github.com/athenabriana/shipshape.git
cd shipshape
bun install
bun run companion --help
```

## Set it up

These steps change nothing until you start the service. Run `configure` in a real terminal
of your own, never through a chat's `!` command or any other tool that records what you
type: a token typed there lands in that tool's transcript.

1. **Create a bot.** In Telegram, message [@BotFather](https://t.me/BotFather), send
   `/newbot`, and give it a display name and a username ending in `bot`. BotFather replies
   with a token like `123456789:AAH...`. Skip this when you already have the bot.
2. **Save the bot's token.** It asks without showing what you type, and writes
   `~/.local/state/companion-telegram/.env` with mode `600`:

   ```bash
   bunx github:athenabriana/shipshape configure bot
   ```

3. **Log in to Claude.** This runs `claude setup-token` with your own Claude account (it
   signs in with your Claude subscription in the browser and prints a token that lasts one
   year and starts with `sk-ant-`), then asks you to paste that token, hidden, into the same
   file:

   ```bash
   bunx github:athenabriana/shipshape configure claude --setup-token
   ```

   Already have the token? `bunx github:athenabriana/shipshape configure claude` asks for it without running
   `setup-token`. The service gives that token to the Claude Code process the SDK starts,
   and to nothing else: the transcriber, the watch and the merge gate get no token of the
   service's, and `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` keeps it out of the commands the agent
   runs. The log says which login is in use, never the value. When the year is up, the agent
   tells you in the chat; run the same command again.

   **Login and Anthropic's terms.** Anthropic's Agent SDK overview
   ([overview](https://code.claude.com/docs/en/agent-sdk/overview)) says: "Unless
   previously approved, Anthropic does not allow third party developers to offer claude.ai
   login or rate limits for their products, including agents built on the Claude Agent
   SDK. Use the API key authentication methods described in the Quickstart instead." The companion
   documents `claude setup-token` as its login, each person with their own account, and
   you decide how that sentence applies to you. An API key works instead: put
   `ANTHROPIC_API_KEY=...` in the same `.env` and leave `CLAUDE_CODE_OAUTH_TOKEN` out (with
   both set, the service uses the setup-token).

4. **Start it.**

   ```bash
   bunx github:athenabriana/shipshape start
   ```

   It runs in the foreground; the log says
   `companion: polling as @YOURBOT`, and two start-up checks say whether the service can
   read GitHub for the agent (`companion: gh: the service reads GitHub as YOU`) and your
   sessions (`companion: sessions: N live Claude Code session(s) readable`). The service
   runs `gh` and `sessions.py` itself, for the agent's `github`, `review_gate`, `merge` and
   `sessions` tools: Claude Code runs the agent's own commands in a process namespace with
   no keyring, where gh has no login and no session is visible, and the agent never holds a
   GitHub token. `Ctrl-C` stops it, and so does `bunx github:athenabriana/shipshape stop` from
   another terminal.

5. **Pair**, the first time. Message the bot; it replies with a six-character code. Then:

   ```bash
   bunx github:athenabriana/shipshape pair CODE
   bunx github:athenabriana/shipshape access policy allowlist
   ```

   The second line makes strangers get no reply at all. A pairing you already have carries
   over. Keep yourself the only one on the allowlist, or set `COMPANION_OWNER_ID` to your
   Telegram user ID. `access` shows the allowlist; `access remove ID` takes someone
   off it.

`bunx github:athenabriana/shipshape status` shows whether each token is set (never its value), the access state and
whether the service runs. Every command takes `--help`.

### Keep it running with systemd (optional)

```ini
# ~/.config/systemd/user/companion.service
[Unit]
Description=Companion, a Telegram assistant

[Service]
# A unit does not get your login shell's PATH: name the folders that hold bun, claude, gh,
# python3 and git (`command -v claude gh` in your terminal shows them).
Environment=PATH=%h/.bun/bin:%h/.local/bin:/home/linuxbrew/.linuxbrew/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.bun/bin/bunx github:athenabriana/shipshape start
Restart=always
RestartSec=30

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now companion
loginctl enable-linger "$USER"
journalctl --user -u companion -f
```

`enable-linger` keeps your user's services running after you log out and starts them at
boot; without it the service stops with your session. Under systemd, stop it with
`systemctl --user stop companion` (`stop` would be undone by `Restart=always`). A restart
reuses the cached install: to move to the newest commit, clear it first
(`rm -rf /tmp/bunx-$(id -u)-shipshape@github@*`), then `systemctl --user restart companion`. On macOS there
is no systemd: run it in the foreground, or under a launchd agent of your own.

### Stop and remove

- Stop: `Ctrl-C` in the foreground, `bunx github:athenabriana/shipshape stop`, or `systemctl --user disable --now companion`.
- Remove the unit: delete `~/.config/systemd/user/companion.service`, then
  `systemctl --user daemon-reload`.
- Remove the tokens: `bunx github:athenabriana/shipshape configure claude --clear` and `bunx github:athenabriana/shipshape configure bot --clear`. Revoke
  Claude's token in your Claude account settings, and the bot's with BotFather's `/revoke`.
- Remove everything: delete `~/.local/state/companion-telegram/` and
  `~/.local/share/companion/`, and the conversations' transcripts under
  `~/.claude/projects/`, in the folder named after `~/.local/share/companion`. A 0.2.0
  install also left `~/.claude/channels/telegram/` (a copy of the bot's token, which the
  service copies back when its own `.env` is missing): delete it too.

## Sessions in other permission modes

Claude Code holds a message between two sessions in different permission modes until
someone approves it, and a desktop session has nowhere to show that approval. Setting
`"crossSessionInbound": "accept"` in `~/.claude/settings.json` delivers them, so the
assistant's `SendMessage` reaches every session. A repository's settings can only tighten
it. It lets any local session message any other one without approval, so weigh it.

## Settings

Set these in the `.env` (or in the unit's environment):

| variable                      | effect                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COMPANION_OWNER_ID`          | the one Telegram user ID the agent answers, needed when more than one is allowlisted                                                                      |
| `COMPANION_SESSION_IDLE_DAYS` | a chat's session idle this long starts fresh, by default 7                                                                                                |
| `COMPANION_SESSION_MAX_MB`    | a chat's session whose transcript grew past this starts fresh, by default 8                                                                               |
| `COMPANION_WATCH_DAILY_CAP`   | watch turns per day, at most, by default 24; past it, events are only logged                                                                              |
| `COMPANION_REPOS`             | folders read without asking, `:`-separated, by default `~/Workspaces`                                                                                     |
| `COMPANION_MODEL`             | the model, by default Claude Code's                                                                                                                       |
| `COMPANION_ASK_TIMEOUT_SEC`   | how long a permission button waits before it denies, by default 600, between 30 and 86400; the turn's 15-minute limit stops counting while a button waits |
| `COMPANION_CLAUDE_PATH`       | the Claude Code executable, by default the Agent SDK's own                                                                                                |
| `COMPANION_SS_ROOT`           | Ship Shape's `plugins/ss` folder, for the merge gate's `patch_id.py`; by default the newest installed `ss` plugin                                         |
| `COMPANION_WATCH`             | `off` turns the watch off                                                                                                                                 |
| `COMPANION_DATA_DIR`          | the agent's working folder, by default `${XDG_DATA_HOME:-~/.local/share}/companion`                                                                       |
| `TELEGRAM_STATE_DIR`          | the state folder, by default `${XDG_STATE_HOME:-~/.local/state}/companion-telegram`                                                                       |

## Formatting, images and voice

- **Markdown replies.** Answers and the `reply`, `notify` and `edit_message` tools take
  ordinary Markdown, converted to Telegram's HTML mode, with plain text as the fallback when
  Telegram refuses it. Underscores inside words and paths stay as written.
- **Drawn images.** `reply` and `notify` take `svgs`, a list of SVG documents, and an `.svg`
  path in `files` works too. Each renders to a PNG on a white background and shows inline;
  the PNG is deleted once sent. A drawing that refers to anything outside itself is
  refused. Rendering uses `@resvg/resvg-js`, which loads only when a message carries an SVG.
- **Voice notes as text.** When a transcriber is set up, a voice note or audio file is
  transcribed on arrival and reaches the agent as her words, tagged
  `voice_transcript="true"`; the recording is deleted after. A merge word never counts by
  voice.

### Set up voice transcription

The default transcriber is `scripts/transcribe-whisper-cpp.sh`, which runs whisper.cpp
locally, so the audio never leaves your machine. It needs `ffmpeg`, whisper.cpp's
`whisper-cli` and a model. The adapter finds `whisper-cli` in this order: the path in
`COMPANION_WHISPER_BIN`, then `whisper-cli` on `PATH`, then the older name `whisper-cpp` on
`PATH`.

On Ubuntu and Pop!\_OS, ffmpeg comes from apt. whisper.cpp has no apt package there, so build
it:

```bash
sudo apt install -y ffmpeg git cmake build-essential
git clone --depth 1 https://github.com/ggml-org/whisper.cpp ~/.local/src/whisper.cpp
cmake -S ~/.local/src/whisper.cpp -B ~/.local/src/whisper.cpp/build -DCMAKE_BUILD_TYPE=Release
cmake --build ~/.local/src/whisper.cpp/build -j --config Release
```

Then set `COMPANION_WHISPER_BIN=$HOME/.local/src/whisper.cpp/build/bin/whisper-cli` in the
`.env`, and download a model to the default path. `ggml-small.bin` handles Portuguese well
on a CPU:

```bash
m="${XDG_DATA_HOME:-$HOME/.local/share}/whisper-cpp"
mkdir -p "$m" && curl -L -o "$m/ggml-small.bin" \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
```

With Homebrew, `brew install whisper-cpp ffmpeg` replaces the apt and build steps. To check
the setup without Telegram, run the adapter on any audio file:
`~/.local/share/companion/runtime/<version>/scripts/transcribe-whisper-cpp.sh some-voice-note.ogg`
(written there once `start` has run; `--version` prints the version) prints the
text, and exit code 3 names what is missing.

| variable                   | effect                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| `COMPANION_WHISPER_BIN`    | the `whisper-cli` binary, when it is not on `PATH`                                       |
| `COMPANION_WHISPER_MODEL`  | the model file, by default `${XDG_DATA_HOME:-~/.local/share}/whisper-cpp/ggml-small.bin` |
| `COMPANION_WHISPER_LANG`   | the spoken language, such as `pt`, by default `auto`                                     |
| `COMPANION_TRANSCRIBE_CMD` | another transcriber: an executable that takes the audio path and prints text, or `off`   |

## Where the state lives

- `~/.local/state/companion-telegram/` (or `$XDG_STATE_HOME/companion-telegram`, or
  `TELEGRAM_STATE_DIR`), mode `700`: both tokens in `.env`, the policy in `access.json`, the
  chat sessions in `sessions.json`, the watch's memory in `watch.json`, the poller's PID in
  `bot.pid`, pairing confirmations in `approved/`, and downloads in `inbox/`. The agent can
  read only `inbox/` there, and the `reply` tool refuses to send any other file from it.
- `~/.local/share/companion/`: the agent's working folder, its memory in `memory/`, and
  the persona and scripts written out in `runtime/<version>/`.
- The conversations themselves are Claude Code transcripts, under `~/.claude/projects/`.

## What reaches Telegram

A permission button shows the command or path the agent wants, and **Ver mais** shows
more of it. Telegram stores that chat on its servers, and bot chats are not end-to-end
encrypted.

## The behavior loop

`behavior/` replays scripted conversations in Portuguese against the real agent, through a
fake Telegram adapter, on this machine's own Claude Code login. `gh`, `sessions.py`, the
merge gate and `SendMessage` are fixtures that record every call; nothing reaches GitHub or
merges. `behavior/goals.md` holds the approved behavior goals (B1 to B14) and how to rerun
the loop: `/ss:iterate` with the conversation judge, its replayer `bun behavior/run.ts`.
`test/behavior.test.ts` runs the same harness on a scripted stand-in, so CI keeps the parts
that need no model honest.

## Upgrading

- **From 0.3.0** (the `companion@shipshape` plugin): stop the old service
  (`systemctl --user disable --now companion`, or `Ctrl-C`), and start it with `bunx github:athenabriana/shipshape start`.
  The state folder, the tokens and the pairing are the same. Then
  `claude plugin uninstall companion@shipshape`, and delete
  `~/.config/systemd/user/companion.service` if you had one.
- **From 0.2.0** (a Claude Code channel session): stop that session first. Both poll the
  same bot, and the newest start replaces the other.
