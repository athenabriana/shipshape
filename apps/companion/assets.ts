/**
 * The persona and the scripts, written out to a folder of the companion's own.
 *
 * Part of the companion, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 * `bunx` keeps the package in its own cache, which a later run may replace with a newer
 * version under the running service. So the persona, the Python scripts the agent and the
 * watch run, and the whisper.cpp wrapper are written on start to
 * `<data dir>/runtime/<version>/`, a folder only she can read (0700), and run from there.
 * Nothing is ever written inside the downloaded package: the state stays in
 * `~/.local/state/companion-telegram/`, the rest in `~/.local/share/companion/`.
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { join } from "path";
import persona from "./persona.md" with { type: "text" };
import githubPy from "./scripts/github.py" with { type: "text" };
import mergeGatePy from "./scripts/merge_gate.py" with { type: "text" };
import sessionsPy from "./scripts/sessions.py" with { type: "text" };
import watchPy from "./scripts/watch.py" with { type: "text" };
import whisperSh from "./scripts/transcribe-whisper-cpp.sh" with { type: "text" };
import pkg from "./package.json" with { type: "json" };

export const VERSION: string = pkg.version;

/** Each embedded file: its path under the runtime folder, its text, and whether it runs. */
export const FILES: { path: string; text: string; exec?: boolean }[] = [
  { path: "persona.md", text: persona },
  { path: "scripts/github.py", text: githubPy },
  { path: "scripts/merge_gate.py", text: mergeGatePy },
  { path: "scripts/sessions.py", text: sessionsPy },
  { path: "scripts/watch.py", text: watchPy },
  { path: "scripts/transcribe-whisper-cpp.sh", text: whisperSh, exec: true },
];

/**
 * Writes the embedded files to `<dataDir>/runtime/<version>/` and returns that folder. A file
 * already there with the same text is left alone; any other is replaced whole (written
 * beside it, then renamed), so a running script never reads half a file.
 */
export function unpackRuntime(dataDir: string, version: string = VERSION): string {
  const root = join(dataDir, "runtime", version);
  mkdirSync(join(root, "scripts"), { recursive: true, mode: 0o700 });
  chmodSync(join(dataDir, "runtime"), 0o700);
  chmodSync(root, 0o700);
  for (const f of FILES) {
    const to = join(root, f.path);
    const mode = f.exec ? 0o700 : 0o600;
    if (existsSync(to) && readFileSync(to, "utf8") === f.text) {
      chmodSync(to, mode);
      continue;
    }
    // A temp name of this process's own: a second start may unpack at the same moment.
    const tmp = `${to}.${process.pid}.tmp`;
    writeFileSync(tmp, f.text, { mode });
    renameSync(tmp, to);
  }
  runtimeDir = root;
  return root;
}

/** The runtime folder once unpacked; before that, this source folder (tests, `bun cli.ts`). */
let runtimeDir: string = import.meta.dir;
export function runtimeRoot(): string {
  return runtimeDir;
}
