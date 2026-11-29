# Telegram access

> Adapted from the official Telegram channel plugin's `ACCESS.md` (Apache-2.0). Upstream's
> `/telegram:access` skill is the `pair` and `access` commands here, which you run in your own
> terminal, and the state lives in `~/.local/state/companion-telegram/`. The service's agent
> serves one owner in a DM: the allowlist decides who can pair, and only the owner (the one
> person allowlisted, or `COMPANION_OWNER_ID`) is answered. Groups never reach the agent.

A Telegram bot is publicly addressable: anyone who finds its username can DM it. By default a
DM from an unknown sender triggers **pairing**: the bot replies with a six-character code and
drops the message. You approve them with `bunx github:athenabriana/shipshape pair <code>`; after that, their messages pass.

All state lives in `~/.local/state/companion-telegram/access.json` (or `TELEGRAM_STATE_DIR`).
The `pair` and `access` commands edit that file; the service re-reads it on every inbound message,
so a change holds without a restart. A Telegram message never changes access. Set
`TELEGRAM_ACCESS_MODE=static` to pin the config to what was on disk at start (pairing is
unavailable then, since it writes at runtime).

## DM policies

| policy              | what an unknown sender gets                                   |
| ------------------- | ------------------------------------------------------------- |
| `pairing` (default) | a pairing code, and the message is dropped                    |
| `allowlist`         | nothing: the message is dropped silently                      |
| `disabled`          | everyone is dropped, the allowlist included                   |

Once you are paired, `access policy allowlist` stops strangers from getting codes.

## Commands

Each runs as `bunx github:athenabriana/shipshape <command>`, or `bun run companion <command>` from a clone.


| command                           | effect                                                                     |
| --------------------------------- | -------------------------------------------------------------------------- |
| `access`                          | the policy, the allowlist and the pending codes                            |
| `pair a4f91c`                     | approves the code: its sender joins `allowFrom` and the bot tells them     |
| `access deny a4f91c`              | drops a pending code; the sender is not told                               |
| `access allow 412587349`          | adds a Telegram user ID directly                                           |
| `access remove 412587349`         | takes an ID off the allowlist                                              |
| `access policy allowlist`         | sets `dmPolicy`: `pairing`, `allowlist` or `disabled`                      |
| `access set ackReaction 👀`       | a delivery option: `ackReaction`, `replyToMode`, `textChunkLimit`, `chunkMode` |

User IDs are numeric (`412587349`). DM [@userinfobot](https://t.me/userinfobot) to see yours;
pairing captures it for you.

## Delivery options

- **`ackReaction`** reacts to an inbound message on receipt. Telegram accepts only its fixed
  list of reaction emoji (👍 👀 🔥 👌 🤝 and the rest of the Bot API list); `""` turns it off.
- **`replyToMode`** threads a reply split into chunks: `first` (the default) threads the first
  chunk under her message, `all` every chunk, `off` none.
- **`textChunkLimit`** is where a reply is split, at most 4096 (Telegram's limit).
- **`chunkMode`**: `length` cuts at the limit, `newline` prefers paragraph breaks.

## The file

```jsonc
{
  "dmPolicy": "pairing",
  "allowFrom": ["412587349"],
  "groups": {},
  "pending": {
    "a4f91c": { "senderId": "...", "chatId": "...", "createdAt": 0, "expiresAt": 0 }
  },
  "ackReaction": "👀"
}
```

A missing file is the `pairing` policy with empty lists, so the first DM triggers pairing.
When the file is missing and `TELEGRAM_STATE_DIR` is unset, a 0.2.0 file in
`~/.claude/channels/telegram/` is read as the starting state.
