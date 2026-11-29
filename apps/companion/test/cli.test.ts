import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const cli = join(import.meta.dir, "..", "cli.ts");
const run = (args: string[], state = mkdtempSync(join(tmpdir(), "companion-cli-"))) => {
  const r = Bun.spawnSync(["bun", cli, ...args], {
    env: { ...process.env, TELEGRAM_STATE_DIR: state },
  });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
};

test("every command has its help", () => {
  expect(run(["--help"]).out).toContain("Usage: bunx github:athenabriana/shipshape <command>");
  for (const c of ["start", "stop", "status", "configure", "pair", "access"])
    expect([c, run([c, "--help"]).out]).toEqual([
      c,
      expect.stringContaining(`Usage: bunx github:athenabriana/shipshape ${c}`),
    ]);
});

test("an unknown command or option says so and exits 2", () => {
  expect(run(["launch"]).code).toBe(2);
  expect(run(["start", "--daemon"]).code).toBe(2);
  expect(run(["access", "nuke"]).code).toBe(2);
  expect(run(["stop", "now"]).code).toBe(2);
  // Built-in names are no commands; a token typed as an argument is not echoed back.
  expect(run(["toString"]).code).toBe(2);
  expect(run(["constructor", "--help"]).code).toBe(2);
  const typo = run(["configure", "123456789:AAH-this-is-not-echoed"]);
  expect(typo.code).toBe(2);
  expect(typo.err).not.toContain("this-is-not-echoed");
  expect(run(["status", "--verbose"]).code).toBe(2);
});

test("pair and access run on the state folder; stop finds nothing running", () => {
  const state = mkdtempSync(join(tmpdir(), "companion-cli-"));
  writeFileSync(
    join(state, "access.json"),
    JSON.stringify({
      pending: {
        k7x2pq: {
          senderId: "42",
          chatId: "42",
          createdAt: Date.now(),
          expiresAt: Date.now() + 60_000,
        },
      },
    }),
  );
  expect(run(["pair", "k7x2pq"], state)).toMatchObject({
    code: 0,
    out: expect.stringContaining("Paired 42"),
  });
  expect(run(["access"], state).out).toContain("Allowed (1): 42");
  expect(run(["access", "policy", "allowlist"], state).code).toBe(0);
  expect(run(["pair", "k7x2pq"], state).code).toBe(1);
  expect(run(["stop"], state).out).toContain("Not running");
  expect(run(["status"], state).out).toContain("Service: not running");
});
