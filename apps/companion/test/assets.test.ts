import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, statSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { FILES, runtimeRoot, unpackRuntime } from "../assets.ts";

test("the persona and the scripts are written out, private, and their text kept", () => {
  const data = mkdtempSync(join(tmpdir(), "companion-assets-"));
  const root = unpackRuntime(data, "9.9.9");
  expect(root).toBe(join(data, "runtime", "9.9.9"));
  expect(runtimeRoot()).toBe(root);
  expect(statSync(root).mode & 0o777).toBe(0o700);
  for (const f of FILES) {
    const p = join(root, f.path);
    expect(readFileSync(p, "utf8")).toBe(f.text);
    expect([f.path, statSync(p).mode & 0o777]).toEqual([f.path, f.exec ? 0o700 : 0o600]);
  }
  expect(readFileSync(join(root, "persona.md"), "utf8")).toContain("<memory-dir>");
  // A second start leaves equal files alone and finds the same folder.
  expect(unpackRuntime(data, "9.9.9")).toBe(root);
});
