import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  allow,
  deny,
  describe as describeAccess,
  loadAccess,
  pair,
  remove,
  setOption,
  setPolicy,
} from "../access.ts";

const env = { TELEGRAM_STATE_DIR: "set" };
const fresh = () => mkdtempSync(join(tmpdir(), "companion-access-"));
const seed = (dir: string, pending: object) =>
  writeFileSync(
    join(dir, "access.json"),
    JSON.stringify({ dmPolicy: "pairing", allowFrom: [], groups: {}, pending, ackReaction: "👀" }),
  );

test("pair lets the code's sender in, drops the code and tells the service", () => {
  const dir = fresh();
  seed(dir, {
    abc123: { senderId: "412587349", chatId: "412587349", createdAt: 0, expiresAt: 2000 },
  });
  expect(pair(dir, "abc123", 1000, env)).toMatchObject({ ok: true });
  const a = loadAccess(dir, env);
  expect(a.allowFrom).toEqual(["412587349"]);
  expect(a.pending).toEqual({});
  expect(a.ackReaction).toBe("👀");
  expect(readFileSync(join(dir, "approved", "412587349"), "utf8")).toBe("412587349");
});

test("an unknown or expired code changes nothing on the allowlist", () => {
  const dir = fresh();
  seed(dir, { old999: { senderId: "1", chatId: "1", createdAt: 0, expiresAt: 10 } });
  expect(pair(dir, "nope", 100, env).ok).toBe(false);
  expect(pair(dir, "old999", 100, env)).toMatchObject({
    ok: false,
    message: expect.stringContaining("expired"),
  });
  expect(loadAccess(dir, env).allowFrom).toEqual([]);
  expect(existsSync(join(dir, "approved"))).toBe(false);
});

test("a pending entry with no valid user id is refused", () => {
  const dir = fresh();
  seed(dir, { bad: { senderId: "../x", chatId: "1", createdAt: 0, expiresAt: 9e15 } });
  expect(pair(dir, "bad", 0, env).ok).toBe(false);
  expect(existsSync(join(dir, "approved"))).toBe(false);
});

test("allow, remove, deny, policy and options edit the file", () => {
  const dir = fresh();
  seed(dir, { c1: { senderId: "5", chatId: "5", createdAt: 0, expiresAt: 9e15 } });
  expect(allow(dir, "77", env).ok).toBe(true);
  expect(allow(dir, "not-an-id", env).ok).toBe(false);
  expect(loadAccess(dir, env).allowFrom).toEqual(["77"]);
  expect(remove(dir, "77", env).ok).toBe(true);
  expect(remove(dir, "77", env).ok).toBe(false);
  expect(deny(dir, "c1", env).ok).toBe(true);
  expect(setPolicy(dir, "allowlist", env).ok).toBe(true);
  expect(setPolicy(dir, "open", env).ok).toBe(false);
  expect(setOption(dir, "replyToMode", "all", env).ok).toBe(true);
  expect(setOption(dir, "textChunkLimit", "99999", env).ok).toBe(false);
  expect(setOption(dir, "dmPolicy", "disabled", env).ok).toBe(false);
  // Inherited names are no options and no codes.
  expect(setOption(dir, "toString", "x", env).ok).toBe(false);
  expect(setOption(dir, "__proto__", "x", env).ok).toBe(false);
  expect(deny(dir, "toString", env).ok).toBe(false);
  expect(pair(dir, "constructor", 0, env).ok).toBe(false);
  const a = loadAccess(dir, env);
  expect([a.dmPolicy, a.replyToMode, a.pending]).toEqual(["allowlist", "all", {}]);
  expect(describeAccess(a)).toContain("DM policy: allowlist");
});

test("a missing file is the default; the 0.2.0 file is read when the state dir is the default", () => {
  const home = fresh();
  const legacy = join(home, ".claude", "channels", "telegram");
  require("fs").mkdirSync(legacy, { recursive: true });
  writeFileSync(join(legacy, "access.json"), '{"allowFrom":["9"]}');
  const dir = join(home, "state");
  expect(loadAccess(dir, { CLAUDE_CONFIG_DIR: join(home, ".claude") }).allowFrom).toEqual(["9"]);
  expect(loadAccess(dir, env).allowFrom).toEqual([]);
});
