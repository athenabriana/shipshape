#!/usr/bin/env bun
/**
 * `ssc`: Athena's Telegram companion as one program.
 *
 * Part of ssc, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 *   ssc start                 runs the service in the foreground (a systemd unit runs this)
 *   ssc stop                  stops a running service
 *   ssc status                the tokens (never their values), access, and whether it runs
 *   ssc configure [bot|claude] [--setup-token] [--clear]
 *                             saves a token in the state folder's .env, hidden as you type
 *   ssc pair <code>           lets the person who got that code from the bot in
 *   ssc access [list|allow|remove|deny|policy|set] ...
 *                             the allowlist and the DM policy
 *
 * Built into a single binary with `bun build --compile cli.ts`. Every command reads the same
 * state folder the service does: TELEGRAM_STATE_DIR, else
 * ${XDG_STATE_HOME:-~/.local/state}/companion-telegram.
 */

import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";
import * as access from "./access.ts";
import { VERSION } from "./assets.ts";
import { svgRenderer } from "./media.ts";
import { childEnv } from "./redact.ts";
import { stateDir } from "./state.ts";
import { clearToken, saveToken, tokenStatus, TOKENS, type TokenKind } from "./tokens.ts";

const HELP: Record<string, string> = {
  "": `ssc ${VERSION}: Athena's Telegram companion, answering through the Claude Agent SDK.

Usage: ssc <command> [options]

Commands:
  start       run the service in the foreground
  stop        stop a running service
  status      tokens, access and whether the service runs
  configure   save the bot's token and Claude's (hidden as you type)
  pair        approve a pairing code the bot sent
  access      the allowlist and the DM policy

Run \`ssc <command> --help\` for a command's options.
State folder: ${stateDir()}`,
  start: `Usage: ssc start [--foreground]

Runs the service in the foreground until Ctrl-C or SIGTERM: it polls the bot, answers the
owner's DMs through the Claude Agent SDK, and runs the watch. The tokens come from the state
folder's .env (ssc configure). A newer start replaces an older one, since one bot has one
poller. For a service that survives logout, see the systemd unit in the README.`,
  stop: `Usage: ssc stop

Sends SIGTERM to the running service (its pid is in the state folder's bot.pid) and waits for
it to end. Under systemd, use \`systemctl --user stop ssc\` instead, or the unit restarts it.`,
  status: `Usage: ssc status

Prints whether each token is set (never its value), the .env's mode, the DM policy, the
allowlist, pending codes, and whether the service runs.`,
  configure: `Usage: ssc configure [bot|claude] [--setup-token] [--clear]

  ssc configure                 asks for the bot's token, then Claude's
  ssc configure bot             the bot's token, from BotFather (123456789:AAH...)
  ssc configure claude          Claude's token, printed by \`claude setup-token\` (sk-ant-...)
  ssc configure claude --setup-token
                                runs \`claude setup-token\` first, then asks for its token
  ssc configure bot --clear     removes a token (the same for claude)

A token typed at a terminal is not shown. From a pipe, the first line is read
(\`printf '%s\\n' "$TOKEN" | ssc configure bot\`). Saved to the state folder's .env, mode 600.`,
  pair: `Usage: ssc pair <code>

Approves the code the bot sent to someone who DMed it: they join the allowlist, and the bot
tells them they are in. Run it yourself: a Telegram message never changes access.`,
  access: `Usage: ssc access [list]
       ssc access allow <user-id>
       ssc access remove <user-id>
       ssc access deny <code>
       ssc access policy <pairing|allowlist|disabled>
       ssc access set <ackReaction|replyToMode|textChunkLimit|chunkMode> <value>

The service answers only its owner: the one person on the allowlist, or COMPANION_OWNER_ID.
"pairing" lets a stranger get a code; "allowlist" drops them silently; "disabled" answers
nobody. The service re-reads access.json on every message.`,
};

function out(text: string): void {
  process.stdout.write(`${text}\n`);
}
function fail(text: string, code = 1): never {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

/** One line typed with no echo, or the first line of a pipe. Never printed. */
export async function readSecret(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    const text = await Bun.stdin.text();
    return text.split(/\r?\n/)[0] ?? "";
  }
  process.stderr.write(prompt);
  return new Promise((resolve) => {
    let value = "";
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write("\n");
    };
    const onData = (chunk: Buffer | string) => {
      for (const ch of chunk.toString()) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          cleanup();
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function configureOne(dir: string, kind: TokenKind, setupToken: boolean): Promise<boolean> {
  if (kind === "claude" && setupToken) {
    const claude = process.env.SSC_CLAUDE_PATH || Bun.which("claude");
    if (!claude) fail("Claude Code is not installed (no `claude` on PATH, no SSC_CLAUDE_PATH).");
    process.stderr.write("Running `claude setup-token`. Copy the token it prints.\n");
    // Its own terminal, and no token of the service's in its environment.
    const run = Bun.spawn([claude, "setup-token"], {
      stdio: ["inherit", "inherit", "inherit"],
      env: childEnv() as Record<string, string>,
    });
    if ((await run.exited) !== 0) fail("`claude setup-token` did not finish. Nothing saved.");
  }
  const saved = saveToken(dir, kind, await readSecret(`${TOKENS[kind].label}: `));
  (saved.ok ? out : (m: string) => process.stderr.write(`${m}\n`))(saved.message);
  return saved.ok;
}

async function configure(args: string[], dir: string): Promise<void> {
  const kinds = args.filter((a) => a === "bot" || a === "claude") as TokenKind[];
  const unknown = args.filter((a) => !["bot", "claude", "--setup-token", "--clear"].includes(a));
  if (unknown.length) fail(`Unknown: ${unknown.join(" ")}\n\n${HELP.configure}`, 2);
  if (args.includes("--clear")) {
    if (kinds.length !== 1) fail("Name the token to clear: ssc configure bot --clear", 2);
    out(clearToken(dir, kinds[0]));
    return;
  }
  if (kinds.length === 0 && !process.stdin.isTTY)
    fail("From a pipe, name the token: ssc configure bot (or claude)", 2);
  let ok = true;
  for (const kind of kinds.length ? kinds : (["bot", "claude"] as TokenKind[])) {
    if (kinds.length === 0) process.stderr.write(`${tokenLine(dir, kind)}\n`);
    ok = (await configureOne(dir, kind, args.includes("--setup-token"))) && ok;
  }
  if (!ok) process.exit(2);
  out("Restart the service for a new token to take effect (ssc stop, then ssc start).");
}

function tokenLine(dir: string, kind: TokenKind): string {
  return `${TOKENS[kind].label}: ${tokenStatus(dir, kind)}`;
}

/** The pid in bot.pid when that process still runs ssc or the service, else undefined. */
export function runningPid(dir: string): number | undefined {
  let pid: number;
  try {
    pid = parseInt(readFileSync(join(dir, "bot.pid"), "utf8"), 10);
    if (!(pid > 1)) return undefined;
    process.kill(pid, 0);
  } catch {
    return undefined;
  }
  try {
    const cmd = execFileSync("ps", ["-p", String(pid), "-o", "args="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: childEnv() as NodeJS.ProcessEnv,
    });
    return /(^|[\s/])((start-)?server\.ts|ssc(-[\w.-]+)?\s+start|cli\.ts\s+start)(\s|$)/.test(cmd)
      ? pid
      : undefined;
  } catch {
    return undefined;
  }
}

async function stop(dir: string): Promise<void> {
  const pid = runningPid(dir);
  if (!pid) {
    out("Not running.");
    return;
  }
  process.kill(pid, "SIGTERM");
  for (let i = 0; i < 50; i++) {
    await Bun.sleep(100);
    try {
      process.kill(pid, 0);
    } catch {
      out(`Stopped (pid ${pid}).`);
      return;
    }
  }
  fail(`pid ${pid} is still running after 5 s.`);
}

function status(dir: string): void {
  const pid = runningPid(dir);
  out(
    [
      `ssc ${VERSION}`,
      `State folder: ${dir}`,
      tokenLine(dir, "bot"),
      tokenLine(dir, "claude"),
      `Claude Code: ${process.env.SSC_CLAUDE_PATH || Bun.which("claude") || "not found (install it, or set SSC_CLAUDE_PATH)"}`,
      `SVG diagrams: ${svgRenderer() ? "rendered as images" : "not available in this build"}`,
      access.describe(access.loadAccess(dir)),
      `Service: ${pid ? `running (pid ${pid})` : "not running"}`,
    ].join("\n"),
  );
}

function accessCommand(args: string[], dir: string): void {
  const [sub = "list", a, b] = args;
  const show = (r: { ok: boolean; message: string }) => {
    if (!r.ok) fail(r.message);
    out(r.message);
  };
  const need = (v: string | undefined, what: string): string =>
    v ?? fail(`Missing ${what}.\n\n${HELP.access}`, 2);
  switch (sub) {
    case "list":
      out(access.describe(access.loadAccess(dir)));
      return;
    case "allow":
      return show(access.allow(dir, need(a, "the user id")));
    case "remove":
      return show(access.remove(dir, need(a, "the user id")));
    case "deny":
      return show(access.deny(dir, need(a, "the code")));
    case "policy":
      return show(access.setPolicy(dir, need(a, "the policy")));
    case "set":
      return show(access.setOption(dir, need(a, "the option"), need(b, "the value")));
    default:
      fail(`Unknown: access ${sub}\n\n${HELP.access}`, 2);
  }
}

export async function main(argv: string[]): Promise<void> {
  const [command = "", ...args] = argv;
  if (command === "--version" || command === "-v") return out(VERSION);
  if (command === "" || command === "--help" || command === "-h" || command === "help")
    return out(HELP[""]);
  if (!(command in HELP)) fail(`Unknown command: ${command}\n\n${HELP[""]}`, 2);
  if (args.includes("--help") || args.includes("-h")) return out(HELP[command]);
  const dir = stateDir();
  switch (command) {
    case "start":
      if (args.some((a) => a !== "--foreground")) fail(HELP.start, 2);
      await import("./server.ts");
      return;
    case "stop":
      return stop(dir);
    case "status":
      return status(dir);
    case "configure":
      return configure(args, dir);
    case "pair": {
      if (args.length !== 1) fail(HELP.pair, 2);
      const r = access.pair(dir, args[0]);
      if (!r.ok) fail(r.message);
      return out(r.message);
    }
    case "access":
      return accessCommand(args, dir);
  }
}

if (import.meta.main) {
  // A failure below says what went wrong in one line, never a stack with paths and state.
  main(process.argv.slice(2)).catch((err) =>
    fail(`ssc: ${err instanceof Error ? err.message : String(err)}`),
  );
}
