import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// `configure` from a pipe, as a script or a test types it: the first line is the token.
const cli = join(import.meta.dir, "..", "cli.ts");

function run(state: string, args: string[], input = "") {
  const r = Bun.spawnSync(["bun", cli, ...args], {
    stdin: Buffer.from(input),
    env: { ...process.env, TELEGRAM_STATE_DIR: state },
  });
  return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
}

const fresh = () => {
  const state = join(mkdtempSync(join(tmpdir(), "companion-token-")), "st");
  mkdirSync(state);
  return state;
};

test("configure bot keeps other keys, writes mode 600 and never prints the token", () => {
  const state = fresh();
  writeFileSync(join(state, ".env"), "TELEGRAM_ACCESS_MODE=static\nTELEGRAM_BOT_TOKEN=old\n");
  const r = run(state, ["configure", "bot"], "123456:AAH_secret-x\n");
  expect(r.code).toBe(0);
  expect(r.out).not.toContain("AAH_secret");
  expect(readFileSync(join(state, ".env"), "utf8")).toBe(
    "TELEGRAM_ACCESS_MODE=static\nTELEGRAM_BOT_TOKEN=123456:AAH_secret-x\n",
  );
  expect(statSync(join(state, ".env")).mode & 0o777).toBe(0o600);
  const status = run(state, ["status"]).out;
  expect(status).toContain("Bot token: set");
  expect(status).not.toContain("AAH_secret");
});

test("a folder configure makes is 0700; an existing one keeps its mode", () => {
  const state = join(mkdtempSync(join(tmpdir(), "companion-token-")), "new");
  expect(run(state, ["configure", "bot"], "123456:AAH_x-y\n").code).toBe(0);
  expect(statSync(state).mode & 0o777).toBe(0o700);
  expect(statSync(join(state, ".env")).mode & 0o777).toBe(0o600);
});

test("configure refuses an empty or malformed token and writes nothing", () => {
  const state = fresh();
  expect(run(state, ["configure", "bot"], "\n").code).toBe(2);
  expect(run(state, ["configure", "bot"], "not a token\n").code).toBe(2);
  expect(run(state, ["configure", "claude"], "123456:AAH_bot\n").code).toBe(2);
  expect(existsSync(join(state, ".env"))).toBe(false);
});

test("--clear drops only that token, and the file when nothing else is left", () => {
  const state = fresh();
  writeFileSync(join(state, ".env"), "TELEGRAM_ACCESS_MODE=static\nTELEGRAM_BOT_TOKEN=1:a\n");
  run(state, ["configure", "bot", "--clear"]);
  expect(readFileSync(join(state, ".env"), "utf8")).toBe("TELEGRAM_ACCESS_MODE=static\n");
  writeFileSync(join(state, ".env"), "TELEGRAM_BOT_TOKEN=1:a\n");
  run(state, ["configure", "bot", "--clear"]);
  expect(existsSync(join(state, ".env"))).toBe(false);
});

test("configure claude saves Claude's token beside the bot's, never printing it", () => {
  const state = fresh();
  writeFileSync(join(state, ".env"), "TELEGRAM_BOT_TOKEN=123456:AAH_bot\n");
  const token = "sk-ant-oat01-" + "x".repeat(40);
  const r = run(state, ["configure", "claude"], `${token}\n`);
  expect(r.code).toBe(0);
  expect(r.out).not.toContain("xxxxxxxx");
  expect(readFileSync(join(state, ".env"), "utf8")).toBe(
    `TELEGRAM_BOT_TOKEN=123456:AAH_bot\nCLAUDE_CODE_OAUTH_TOKEN=${token}\n`,
  );
  expect(run(state, ["status"]).out).toContain("Claude token: set");
  run(state, ["configure", "claude", "--clear"]);
  expect(readFileSync(join(state, ".env"), "utf8")).toBe("TELEGRAM_BOT_TOKEN=123456:AAH_bot\n");
});

test("a CRLF .env is read as the service reads it", () => {
  const state = fresh();
  writeFileSync(join(state, ".env"), "TELEGRAM_BOT_TOKEN=123456:AAH_bot\r\nX=1\r\n");
  expect(run(state, ["status"]).out).toContain("Bot token: set");
});

test("from a pipe, configure with no token named asks for one", () => {
  expect(run(fresh(), ["configure"], "123456:AAH_x\n").code).toBe(2);
});
