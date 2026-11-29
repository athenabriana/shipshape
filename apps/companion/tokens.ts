/**
 * The service's two tokens in the state folder's `.env`: saved, cleared and checked, never
 * printed.
 *
 * Part of the companion, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 * The bot's token (`TELEGRAM_BOT_TOKEN`, from BotFather) and Claude's
 * (`CLAUDE_CODE_OAUTH_TOKEN`, printed by `claude setup-token`). The folder is 0700 and the
 * file 0600; a write goes beside the file and is renamed over it, so no other key in the
 * file (such as `TELEGRAM_ACCESS_MODE`) is lost and no half-written file is ever read.
 */

import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { join } from "path";
import { legacyStateDir } from "./state.ts";

export type TokenKind = "bot" | "claude";

export const TOKENS: Record<
  TokenKind,
  { key: string; shape: RegExp; label: string; wrong: string }
> = {
  bot: {
    key: "TELEGRAM_BOT_TOKEN",
    shape: /^[0-9]+:[A-Za-z0-9_-]+$/,
    label: "Bot token",
    wrong: "That does not look like a BotFather token (123456789:AAH...). Nothing saved.",
  },
  claude: {
    key: "CLAUDE_CODE_OAUTH_TOKEN",
    shape: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
    label: "Claude token",
    wrong: "That does not look like a token from `claude setup-token` (sk-ant-...). Nothing saved.",
  },
};

type Env = Record<string, string | undefined>;

const envFile = (dir: string) => join(dir, ".env");

/** The file's lines without the token's own, CRLF read as LF. */
function linesWithout(dir: string, key: string): string[] {
  if (!existsSync(envFile(dir))) return [];
  return readFileSync(envFile(dir), "utf8")
    .split(/\r?\n/)
    .filter((l) => l !== "" && !l.startsWith(`${key}=`));
}

function writeEnv(dir: string, lines: string[]): void {
  // A folder this command makes is 0700; an existing one (TELEGRAM_STATE_DIR) keeps its
  // mode, since it may be shared: the file itself is always 0600.
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  else if ((statSync(dir).mode & 0o077) !== 0)
    process.stderr.write(`note: ${dir} is readable by others; the token file is 600\n`);
  const tmp = `${envFile(dir)}.${process.pid}.tmp`;
  writeFileSync(tmp, lines.map((l) => `${l}\n`).join(""), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, envFile(dir));
}

/** Saves a token after checking its shape. The token is never part of what is returned. */
export function saveToken(
  dir: string,
  kind: TokenKind,
  raw: string,
): { ok: true; message: string } | { ok: false; message: string } {
  const t = TOKENS[kind];
  const token = raw.replace(/\s+/g, "");
  if (!t.shape.test(token)) return { ok: false, message: t.wrong };
  writeEnv(dir, [...linesWithout(dir, t.key), `${t.key}=${token}`]);
  return { ok: true, message: `${t.label}: saved to ${envFile(dir)} (mode 600)` };
}

/** Removes a token's line, and the file when nothing else is left. */
export function clearToken(dir: string, kind: TokenKind, env: Env = process.env): string {
  const t = TOKENS[kind];
  const legacy = join(legacyStateDir(env), ".env");
  const legacyNote =
    !env.TELEGRAM_STATE_DIR && holdsKey(legacy, t.key)
      ? `\n${t.label}: a 0.2.0 copy is still in ${legacy}, and the service copies it back when its own .env is missing. Delete that file, and revoke the token (BotFather's /revoke, or Claude's account settings).`
      : "";
  if (!existsSync(envFile(dir))) return `${t.label}: already missing${legacyNote}`;
  const rest = linesWithout(dir, t.key);
  if (rest.length === 0) {
    rmSync(envFile(dir));
    return `${t.label}: cleared, .env removed${legacyNote}`;
  }
  writeEnv(dir, rest);
  return `${t.label}: cleared, other keys kept${legacyNote}`;
}

function holdsKey(file: string, key: string): boolean {
  try {
    return readFileSync(file, "utf8")
      .split(/\r?\n/)
      .some((l) => l.startsWith(`${key}=`) && l.length > key.length + 1);
  } catch {
    return false;
  }
}

/** "set", "empty or malformed" or "missing", plus where it was found; never the value. */
export function tokenStatus(dir: string, kind: TokenKind, env: Env = process.env): string {
  const t = TOKENS[kind];
  if (!existsSync(envFile(dir))) {
    const legacy = join(legacyStateDir(env), ".env");
    if (!env.TELEGRAM_STATE_DIR && holdsKey(legacy, t.key))
      return `set in ${legacy}, copied to ${envFile(dir)} when the service next starts`;
    return "missing";
  }
  const line = readFileSync(envFile(dir), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${t.key}=`));
  const mode = (statSync(envFile(dir)).mode & 0o777).toString(8);
  if (line === undefined) return `missing (.env mode ${mode})`;
  return t.shape.test(line.slice(t.key.length + 1))
    ? `set (.env mode ${mode})`
    : `empty or malformed (.env mode ${mode})`;
}
