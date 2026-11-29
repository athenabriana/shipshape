/**
 * Who reaches the bot: pairing, the allowlist and the DM policy in `access.json`.
 *
 * Part of the companion, Apache License, Version 2.0 (see LICENSE and NOTICE). Adapted from the
 * official Telegram channel plugin's access skill (see UPSTREAM.md), now code that the `pair`
 * and `access` commands run in her own terminal.
 *
 * The service re-reads the file on every inbound message, so a change holds at once. A
 * Telegram message never changes access: only these commands, typed by her, do. A write goes
 * beside the file and is renamed over it, mode 600.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { join } from "path";
import { legacyStateDir } from "./state.ts";

export type Policy = "pairing" | "allowlist" | "disabled";
export const POLICIES: Policy[] = ["pairing", "allowlist", "disabled"];

export type Pending = {
  senderId: string;
  chatId: string;
  createdAt: number;
  expiresAt: number;
  replies?: number;
};

export type Access = {
  dmPolicy: Policy;
  allowFrom: string[];
  groups: Record<string, unknown>;
  pending: Record<string, Pending>;
  [option: string]: unknown;
};

type Env = Record<string, string | undefined>;

const defaults = (): Access => ({ dmPolicy: "pairing", allowFrom: [], groups: {}, pending: {} });

/**
 * The state folder's `access.json`; when it is missing and TELEGRAM_STATE_DIR is unset, the
 * 0.2.0 folder's, read as the starting state; else the default.
 */
export function loadAccess(dir: string, env: Env = process.env): Access {
  const files = [join(dir, "access.json")];
  if (!env.TELEGRAM_STATE_DIR) files.push(join(legacyStateDir(env), "access.json"));
  for (const file of files) {
    if (!existsSync(file)) continue;
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<Access>;
    return {
      ...parsed,
      dmPolicy: parsed.dmPolicy ?? "pairing",
      allowFrom: parsed.allowFrom ?? [],
      groups: parsed.groups ?? {},
      pending: parsed.pending ?? {},
    };
  }
  return defaults();
}

export function saveAccess(dir: string, a: Access): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "access.json");
  // A temp name of this process's own: the running service writes access.json too.
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(a, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}

/** A Telegram user id: digits only (a group id carries a leading minus). */
const SENDER = /^\d{1,20}$/;

type Result = { ok: true; message: string } | { ok: false; message: string };

/**
 * Approves a pairing code: its sender joins the allowlist, and `approved/<senderId>` tells
 * the service to greet them.
 */
export function pair(dir: string, code: string, now = Date.now(), env: Env = process.env): Result {
  const a = loadAccess(dir, env);
  const p = Object.hasOwn(a.pending, code) ? a.pending[code] : undefined;
  if (!p) return { ok: false, message: `No pending code ${code}. DM the bot again for a new one.` };
  if (p.expiresAt < now) {
    delete a.pending[code];
    saveAccess(dir, a);
    return { ok: false, message: `Code ${code} expired. DM the bot again for a new one.` };
  }
  if (!SENDER.test(p.senderId) || !SENDER.test(p.chatId))
    return { ok: false, message: `Code ${code} names no valid Telegram user. Nothing changed.` };
  if (!a.allowFrom.includes(p.senderId)) a.allowFrom.push(p.senderId);
  delete a.pending[code];
  saveAccess(dir, a);
  mkdirSync(join(dir, "approved"), { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, "approved", p.senderId), p.chatId, { mode: 0o600 });
  return { ok: true, message: `Paired ${p.senderId}. The bot will tell them they are in.` };
}

export function deny(dir: string, code: string, env: Env = process.env): Result {
  const a = loadAccess(dir, env);
  if (!Object.hasOwn(a.pending, code)) return { ok: false, message: `No pending code ${code}.` };
  delete a.pending[code];
  saveAccess(dir, a);
  return { ok: true, message: `Code ${code} dropped.` };
}

export function allow(dir: string, id: string, env: Env = process.env): Result {
  if (!SENDER.test(id)) return { ok: false, message: `${id} is not a Telegram user id (digits).` };
  const a = loadAccess(dir, env);
  if (a.allowFrom.includes(id)) return { ok: true, message: `${id} is already allowed.` };
  a.allowFrom.push(id);
  saveAccess(dir, a);
  return { ok: true, message: `${id} allowed.` };
}

export function remove(dir: string, id: string, env: Env = process.env): Result {
  const a = loadAccess(dir, env);
  if (!a.allowFrom.includes(id)) return { ok: false, message: `${id} is not on the allowlist.` };
  a.allowFrom = a.allowFrom.filter((x) => x !== id);
  saveAccess(dir, a);
  return { ok: true, message: `${id} removed.` };
}

export function setPolicy(dir: string, mode: string, env: Env = process.env): Result {
  if (!POLICIES.includes(mode as Policy))
    return { ok: false, message: `The policy is one of ${POLICIES.join(", ")}.` };
  const a = loadAccess(dir, env);
  a.dmPolicy = mode as Policy;
  saveAccess(dir, a);
  return { ok: true, message: `DM policy: ${mode}.` };
}

/** The delivery options, each checked against what the service accepts. */
const OPTIONS: Record<string, (v: string) => unknown> = {
  ackReaction: (v) => (v.length <= 8 ? v : undefined),
  replyToMode: (v) => (["off", "first", "all"].includes(v) ? v : undefined),
  textChunkLimit: (v) =>
    /^\d+$/.test(v) && Number(v) > 0 && Number(v) <= 4096 ? Number(v) : undefined,
  chunkMode: (v) => (["length", "newline"].includes(v) ? v : undefined),
};

export function setOption(dir: string, key: string, value: string, env: Env = process.env): Result {
  const check = Object.hasOwn(OPTIONS, key) ? OPTIONS[key] : undefined;
  if (!check) return { ok: false, message: `The options are ${Object.keys(OPTIONS).join(", ")}.` };
  const v = check(value);
  if (v === undefined) return { ok: false, message: `${value} is not a value ${key} takes.` };
  const a = loadAccess(dir, env);
  a[key] = v;
  saveAccess(dir, a);
  return { ok: true, message: `${key}: ${value}.` };
}

/** The policy, the allowlist and the pending codes, for the `access` and `status` commands. */
export function describe(a: Access, now = Date.now()): string {
  const pending = Object.entries(a.pending).filter(([, p]) => p.expiresAt >= now);
  return [
    `DM policy: ${a.dmPolicy}`,
    `Allowed (${a.allowFrom.length}): ${a.allowFrom.join(", ") || "nobody yet"}`,
    `Pending codes (${pending.length})${pending.length ? ":" : ""}`,
    ...pending.map(
      ([code, p]) =>
        `  ${code}  from ${p.senderId}, ${Math.round((now - p.createdAt) / 60_000)} min ago`,
    ),
  ].join("\n");
}
