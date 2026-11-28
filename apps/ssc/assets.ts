/**
 * The files `ssc` carries inside itself, written out where other programs can run them.
 *
 * Part of ssc, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 * A compiled `ssc` holds its sources in a virtual file system that only Bun can read:
 * `python3` cannot run a script there, and the agent cannot read the persona there. So the
 * persona, the Python scripts the agent and the watch run, and the whisper.cpp wrapper are
 * embedded as text and written on start to `<data dir>/runtime/<version>/`, a folder only
 * she can read (0700). That folder takes the place the plugin's own folder had: the agent's
 * `<runtime>` is it, and the permission policy reads it as the program's own files.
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
    writeFileSync(`${to}.tmp`, f.text, { mode });
    renameSync(`${to}.tmp`, to);
  }
  runtimeDir = root;
  return root;
}

/** The runtime folder once unpacked; before that, this source folder (tests, `bun cli.ts`). */
let runtimeDir: string = import.meta.dir;
export function runtimeRoot(): string {
  return runtimeDir;
}
