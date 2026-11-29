/**
 * What the companion's agent may do on its own, what it may never do, and what it asks
 * Athena about first.
 *
 * Part of the companion, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 * `decide()` is one pure function over a tool call: allow, deny, ask, or merge (a
 * `gh pr merge` in the exact form `merge_gate.py` prints, which `agent.ts` checks against
 * the review gate before it even asks). The service runs it twice: in a `PreToolUse` hook,
 * which sees every call whatever the permission mode, and again in `canUseTool`, which
 * sends the Telegram button for an ask. `staticDenyRules()` repeats the secret paths as
 * Claude Code deny rules, written from the home folder, each folder of her repositories and
 * the plugin's own, so the CLI's own matcher refuses them too, inside a `Grep` over a folder.
 *
 * The rule for Bash is narrow on purpose: a command runs on its own only when it is one
 * plain read whose every argument this file understands (read-only `git` and `gh`, the
 * plugin's two scripts). A file read goes through `Read`, `Grep` and `Glob`, whose paths
 * are checked here and by the deny rules. Anything else asks, after the deny checks ran
 * over the whole text, so neither a pipe nor a nested shell launders what is refused.
 *
 * - Allowed: reading under her repositories, the plugin and the companion's own folders;
 *   read-only `git` and `gh` commands; `sessions.py` and `merge_gate.py`; the companion's
 *   own Telegram tools (a file attached only from where it may read; in a watch turn only
 *   `notify`); `ListAgents`; `SendMessage` in a turn she typed when it speaks of no merge,
 *   push, deploy or approval (else it asks); writes inside the memory folder.
 * - Denied: credential and secret reads (the state folder with the tokens, `.env` and other
 *   secret files, SSH, cloud and `gh` credentials, Claude's own, session keys, transcripts
 *   read raw, the process environment); `gh api` mutations; `gh auth`; approving a review;
 *   every git write, force pushes included; a merge in any form but the gate's, `--admin`
 *   and `--auto` included; deploys; nested shells and interpreters; file writes outside
 *   the memory folder, a shell redirect included.
 * - Everything else asks.
 */

import { existsSync, lstatSync, realpathSync } from "fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "path";

export type Paths = {
  home: string;
  /** The token, access.json, sessions.json: never read by the agent, except `inbox/`. */
  stateDir: string;
  /** The agent's working folder, with `memory/` in it: the only place it writes. */
  dataDir: string;
  /** The companion's runtime folder (assets.ts), for `scripts/sessions.py` and `scripts/merge_gate.py`. */
  pluginRoot: string;
  /** Where her repositories live, read without asking. */
  readRoots: string[];
};

export type MergeDecision = {
  kind: "merge";
  repo: string;
  number: number;
  method: string;
  head: string;
  command: string;
};

export type Decision =
  | { kind: "allow" }
  | { kind: "deny"; reason: string }
  | { kind: "ask"; reason: string }
  | MergeDecision;

const allow: Decision = { kind: "allow" };
const deny = (reason: string): Decision => ({ kind: "deny", reason });
const ask = (reason: string): Decision => ({ kind: "ask", reason });

const SECRET = "credentials and secrets are never read or sent";
const GH_MUTATION = "gh api mutations are not the companion's to run";
// gh's jq and Go-template filters can read the process environment (`--jq '$ENV'`), so no
// gh read carries one: `--json` gives the fields, and the agent reads them itself.
const GH_FILTER_FLAGS = new Set(["-q", "--jq", "-t", "--template"]);
/**
 * A filter flag anywhere in the raw words, a flag's value included: a flag this policy reads
 * as taking a value (`-a`) may be a switch for gh (`gh run list -a` is `--all`), so the word
 * after it is gh's next flag.
 */
function rawFilter(args: string[]): boolean {
  return args.some(
    (a) =>
      GH_FILTER_FLAGS.has(a) ||
      /^--(jq|template)=/.test(a) ||
      (/^-[A-Za-z]/.test(a) && !a.startsWith("--") && /[qt]/.test(a.slice(1))),
  );
}
const GH_FILTER =
  "gh's --jq and --template filters can read the environment: use --json and read the fields yourself";
const NO_GIT_WRITE =
  "git commands that change a repository are not the companion's: it writes no code";
const MERGE_FORM =
  "a merge runs only as the merge_command merge_gate.py printed, exactly: gh pr merge N --repo OWNER/REPO --squash --match-head-commit SHA";

/** The companion's own in-process Telegram tools (agent.ts names the server `telegram`). */
export const TELEGRAM_TOOL_PREFIX = "mcp__telegram__";

/** The built-in tools the agent has at all (`tools` in agent.ts); every other one is absent. */
export const AGENT_TOOLS = [
  "Bash",
  "Read",
  "Grep",
  "Glob",
  "Write",
  "Edit",
  "WebFetch",
  "WebSearch",
  "SendMessage",
  "ListAgents",
  "TodoWrite",
  "ToolSearch",
];

/** Tools that read and change nothing outside the session itself. */
const HARMLESS_TOOLS = new Set(["SendMessage", "ListAgents", "TodoWrite", "ToolSearch"]);

/** Tools named off on top of `AGENT_TOOLS`, in case a build adds one back. */
export const DISALLOWED_TOOLS = [
  "AskUserQuestion",
  "Agent",
  "Task",
  "Monitor",
  "CronCreate",
  "CronDelete",
  "ScheduleWakeup",
  "RemoteTrigger",
  "EnterWorktree",
  "ExitWorktree",
  "EnterPlanMode",
  "ExitPlanMode",
  "NotebookEdit",
  "Skill",
  "Workflow",
  "PushNotification",
];

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit"]);

// ---------------------------------------------------------------- paths

/** `~` expanded, relative paths taken from `base` (the working folder), symlinks resolved. */
export function resolvePath(p: string, paths: Paths, base = paths.dataDir): string {
  const expanded = p === "~" ? paths.home : p.startsWith("~/") ? join(paths.home, p.slice(2)) : p;
  const abs = isAbsolute(expanded) ? resolve(expanded) : resolve(base, expanded);
  return realish(abs);
}

/** The real path of the nearest existing ancestor, with the rest appended. */
function realish(abs: string): string {
  let head = abs;
  const tail: string[] = [];
  while (!existsSync(head)) {
    const up = dirname(head);
    if (up === head) return abs;
    tail.unshift(basename(head));
    head = up;
  }
  try {
    return join(realpathSync(head), ...tail);
  } catch {
    return abs;
  }
}

export function inside(child: string, parent: string): boolean {
  const p = realish(resolve(parent));
  return child === p || child.startsWith(p.endsWith(sep) ? p : p + sep);
}

/** Folders under the home folder that hold credentials. */
const SECRET_HOME_DIRS = [
  ".ssh",
  ".aws",
  ".gnupg",
  ".kube",
  ".azure",
  ".password-store",
  ".config/gh",
  ".config/gcloud",
  ".config/op",
  ".config/hub",
  ".local/share/keyrings",
  ".claude/projects", // raw transcripts: sessions.py reads them, masked
];
const SECRET_HOME_FILES = [".claude.json", ".claude/.credentials.json", ".docker/config.json"];

/** File names that hold a credential wherever they sit, as globs for the deny rules. */
const SECRET_GLOBS = [
  ".env",
  ".env.*",
  ".envrc",
  ".netrc",
  ".npmrc",
  ".pypirc",
  ".git-credentials",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "*.keystore",
  "*.jks",
  "id_rsa*",
  "id_dsa*",
  "id_ecdsa*",
  "id_ed25519*",
  "credentials",
  "credentials.json",
  "*secret*.json",
  "*secret*.yml",
  "*secret*.yaml",
  "*secret*.toml",
  ".git/config",
  ".git/**/config",
  ".git/**/config.worktree",
  ".dev.vars",
  "*.env",
  "*.tfvars",
  "*.tfvars.json",
  "*.tfstate",
  "*.tfstate.*",
  "service-account*.json",
  ".pgpass",
  ".htpasswd",
  ".vault-token",
  "kubeconfig",
  "*.p8",
  "*.ppk",
  "*.kdbx",
  "secrets/**",
];
const SECRET_NAME =
  /^(\.env(\..*)?|.*\.env|.*\.tfvars(\.json)?|\.envrc|\.netrc|\.npmrc|\.pypirc|\.git-credentials|.*\.(pem|key|p12|pfx|keystore|jks)|id_(rsa|dsa|ecdsa|ed25519).*|credentials(\.json)?|.*secrets?\.(json|ya?ml|toml)|\.dev\.vars|.*\.tfstate(\..*)?|service-account.*\.json|\.pgpass|\.htpasswd|\.vault-token|kubeconfig|.*\.(p8|ppk|kdbx))$/i;

/** True when a resolved path holds, or may hold, a credential. */
export function isSecretPath(abs: string, paths: Paths): boolean {
  if (abs === "/proc" || abs.startsWith("/proc/")) return true;
  if (inside(abs, paths.stateDir) && !inside(abs, join(paths.stateDir, "inbox"))) return true;
  const lower = abs.toLowerCase();
  const under = (p: string) => {
    const q = realish(p).toLowerCase();
    return lower === q || lower.startsWith(q + sep);
  };
  for (const d of SECRET_HOME_DIRS) if (under(join(paths.home, d))) return true;
  for (const f of SECRET_HOME_FILES)
    if (lower === realish(join(paths.home, f)).toLowerCase()) return true;
  if (inside(abs, join(paths.home, ".claude", "sessions")) && abs.endsWith(".key")) return true;
  // Lowercase: on a case-insensitive filesystem (macOS) `.GIT/CONFIG` is the same file.
  // A remote URL can carry a token: the repository's config, a submodule's, a worktree's.
  if (/[\\/]\.git[\\/](.+[\\/])?config(\.worktree)?$/.test(lower)) return true;
  // A `secrets/` folder holds credentials whatever its files are called.
  if (/[\\/]secrets([\\/]|$)/.test(lower)) return true;
  return SECRET_NAME.test(basename(abs));
}

function readable(abs: string, paths: Paths): boolean {
  return [paths.dataDir, paths.pluginRoot, join(paths.stateDir, "inbox"), ...paths.readRoots].some(
    (root) => inside(abs, root),
  );
}

/** A glob or search filter that names a secret file. */
function namesSecret(glob: string): boolean {
  return /\.env|\.envrc|tfvars|keystore|\.jks|\.netrc|\.npmrc|\.pypirc|\.dev\.vars|tfstate|service-account|credential|secrets?\.|\.pem|\.key|\.p12|\.pfx|\.p8|\.ppk|\.kdbx|\.pgpass|\.htpasswd|\.vault-token|kubeconfig|secrets\/|id_(rsa|dsa|ecdsa|ed25519)|\.git\/config/i.test(
    glob,
  );
}

/** A glob whose brackets, braces or `?` could spell a secret's name no list can read. */
function obscureGlob(glob: string): boolean {
  return /[[\]{}?]/.test(glob);
}

/**
 * The deny rules Claude Code applies itself. Each is written from the root folder (`//`),
 * since a rule without it is read from the session's working folder, which is not where
 * her repositories are.
 */
export function staticDenyRules(paths: Paths): string[] {
  const abs = (p: string) => `/${p}`; // `//` starts an absolute path in a rule
  const rules: string[] = [];
  for (const tool of ["Read", "Edit"]) {
    rules.push(`${tool}(${abs(paths.stateDir)}/.env)`, `${tool}(${abs(paths.stateDir)}/*.json)`);
    for (const d of SECRET_HOME_DIRS) rules.push(`${tool}(${abs(join(paths.home, d))}/**)`);
    for (const f of SECRET_HOME_FILES) rules.push(`${tool}(${abs(join(paths.home, f))})`);
    rules.push(
      `${tool}(${abs(join(paths.home, ".claude", "sessions"))}/*.key)`,
      `${tool}(//proc/**)`,
    );
    for (const root of new Set([paths.home, ...paths.readRoots, paths.pluginRoot]))
      for (const g of SECRET_GLOBS) rules.push(`${tool}(${abs(root)}/**/${g})`);
  }
  return rules;
}

// ---------------------------------------------------------------- shell

/**
 * A command line split into words, or null when it holds anything a plain split cannot
 * vouch for: a pipe, a chain, a substitution, a variable, a glob, a redirect left after
 * the harmless ones are taken out, or a `~` that names another user's home.
 */
export function shellWords(command: string): string[] | null {
  const words: string[] = [];
  let word = "";
  let inWord = false;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote === "'") {
      if (c === "'") quote = null;
      else word += c;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === "$" || c === "`" || c === "\\") return null;
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      inWord = true;
      continue;
    }
    if (c === " " || c === "\t") {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
      continue;
    }
    if (/[;&|<>`$(){}\[\]*?!\\\n\r#]/.test(c)) return null;
    // `~` expands only at a word's start; `~name` is another home, `~/` is hers.
    if (c === "~" && !inWord && command[i + 1] !== "/" && !/[\s]/.test(command[i + 1] ?? " "))
      return null;
    word += c;
    inWord = true;
  }
  if (quote) return null;
  if (inWord) words.push(word);
  return words;
}

/** The command with every quoted span blanked, scanned left to right as the shell reads it. */
export function unquoted(command: string): string {
  let out = "";
  let quote: '"' | "'" | null = null;
  for (const c of command) {
    if (quote) {
      if (c === quote) {
        quote = null;
        out += c;
      } else out += " ";
      continue;
    }
    if (c === "'" || c === '"') quote = c;
    out += c;
  }
  return out;
}

/** A backslash anywhere but inside a real single-quoted span, scanned as the shell reads. */
export function looseBackslash(command: string): boolean {
  // `$'...'` (ANSI-C quoting) takes backslash escapes inside single quotes: no scan of quote
  // state can follow it, so it is refused whole.
  if (command.includes("$'")) return true;
  let quote: '"' | "'" | null = null;
  for (const c of command) {
    if (quote === "'") {
      if (c === "'") quote = null;
      continue;
    }
    if (c === "\\") return true;
    if (quote === '"') {
      if (c === '"') quote = null;
      continue;
    }
    if (c === "'" || c === '"') quote = c;
  }
  return false;
}

/** Redirects that write nothing: to /dev/null, or stderr onto stdout. */
const HARMLESS_REDIRECTS = /(^|\s)(\d?>\s*\/dev\/null|&>\s*\/dev\/null|2>&1)(?=\s|$)/g;

const SECRET_WORDS =
  /(^|[\s'"=:/])(\.env(\.\w+)?|\.envrc|\.netrc|\.git-credentials|\.npmrc|\.pypirc|\.claude\.json|\.credentials\.json|id_(rsa|dsa|ecdsa|ed25519)\w*|environ|printenv|hosts\.yml)(?=$|[\s'"/;|&)*])/;

/** Paths and names in a raw command that point at a credential, before any parsing. */
export function mentionsSecret(command: string, paths: Paths): boolean {
  if (SECRET_WORDS.test(command)) return true;
  const named = [
    paths.stateDir,
    "companion-telegram",
    "/proc/",
    ".claude/sessions",
    // A bare `.ssh` too: `git -C ~ show HEAD:.ssh/id_rsa` names no `/.ssh`.
    ...SECRET_HOME_DIRS.flatMap((d) => [`/${d}/`, `~/${d}`]),
  ];
  const inbox = join(paths.stateDir, "inbox");
  const withoutInbox = command.split(inbox).join("");
  if (named.some((n) => withoutInbox.includes(n))) return true;
  // A home folder named alone, as a whole path segment: `.ssh`, `HEAD:.ssh/id_rsa`, `~/.aws`,
  // but not `.azure-pipelines/` or `main.azure.tf`.
  return SECRET_HOME_DIRS.some((d) =>
    new RegExp(`(^|[\\s'"=:/])${d.replace(/[.]/g, "\\.")}(?=$|[\\s'"/;|&)*])`).test(withoutInbox),
  );
}

/** A shell or interpreter run on text: whatever it runs escapes every check here. */
const NESTED =
  /(^|[\s;&|(`])(bash|sh|zsh|dash|ksh|fish)\s+(-\w*c|-s)\b|(^|[\s;&|(`])(eval|exec|xargs|source|nohup|setsid|timeout|watch|env)\b|(^|[\s;&|(`])(python3?|node|bun|deno|perl|ruby|php|osascript)\s+-\w*[ce]\b|(^|[\s;&|(`])(bun|npx|bunx|deno)\s+(run|x)\b/;

const ENV_DUMPERS = new Set(["env", "printenv", "set", "export", "declare", "typeset", "compgen"]);
const FILE_WRITERS = new Set([
  "rm",
  "rmdir",
  "mv",
  "cp",
  "mkdir",
  "touch",
  "chmod",
  "chown",
  "chgrp",
  "ln",
  "tee",
  "dd",
  "truncate",
  "shred",
  "install",
  "unlink",
  "sudo",
  "su",
  "doas",
]);

// git: reads only, with the flags that write, run, or reach outside the repository refused.
const GIT_READS = new Set([
  "log",
  "status",
  "diff",
  "show",
  "rev-parse",
  "ls-files",
  "blame",
  "shortlog",
  "describe",
  "merge-base",
  "rev-list",
]);
const GIT_BAD_ARGS =
  /^(-c|--config-env|--output|-o|-O|--exec-path|--upload-pack|--receive-pack|--ext-diff|--no-index|--contents|--git-dir|--work-tree|--namespace|--textconv|--open-files-in-pager)(=|$)|^-O./;
/** Subcommands that write (a branch, tag, stash or worktree listing is judged apart). */
const GIT_WRITES = new Set([
  "add",
  "am",
  "apply",
  "bisect",
  "branch",
  "checkout",
  "cherry-pick",
  "clean",
  "clone",
  "commit",
  "commit-tree",
  "config",
  "fetch",
  "filter-branch",
  "filter-repo",
  "gc",
  "hash-object",
  "init",
  "merge",
  "mv",
  "notes",
  "prune",
  "pull",
  "push",
  "rebase",
  "remote",
  "replace",
  "reset",
  "restore",
  "revert",
  "rm",
  "sparse-checkout",
  "stash",
  "submodule",
  "switch",
  "symbolic-ref",
  "tag",
  "update-index",
  "update-ref",
  "worktree",
  "fast-import",
  "lfs",
  "maintenance",
  "pack-refs",
  "reflog",
  "repack",
  "fsck",
]);
const GIT_LIST_FLAGS = /^(-a|-r|-v|-vv|--list|--show-current|--all|--remotes)$/;

function decideGit(args: string[], paths: Paths): Decision {
  let base = paths.dataDir;
  let i = 0;
  while (i < args.length && (args[i] === "-C" || args[i] === "--no-pager")) {
    if (args[i] === "-C") {
      // Each `-C` is taken from the one before it, as git does.
      const dir = resolvePath(args[i + 1] ?? "", paths, base);
      if (isSecretPath(dir, paths)) return deny(SECRET);
      // The memory folder is the one place the agent writes: a repository planted there
      // could carry a config that runs commands (core.fsmonitor).
      if (inside(dir, paths.dataDir) || !readable(dir, paths))
        return ask("git outside her repositories");
      base = dir;
      i += 2;
    } else i += 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (args.some((a) => GIT_BAD_ARGS.test(a)))
    return deny("git options that run, write or read outside the repository are refused");
  // A subcommand that writes is refused before its arguments are looked at.
  // `git branch NAME` and `git tag NAME` create one: a bare word lists only after `--list`.
  const listFlag = rest.some((a) => a === "--list" || a === "-l");
  const listWord = (a: string, j: number) =>
    GIT_LIST_FLAGS.test(a) ||
    a === "-l" ||
    /^--(contains|merged|no-merged)$/.test(a) ||
    /^--(sort|format)=/.test(a) ||
    (/^[0-9a-f]{7,40}$/.test(a) && /^--(contains|merged|no-merged)$/.test(rest[j - 1] ?? "")) ||
    (listFlag && !a.startsWith("-"));
  const listing =
    ((sub === "branch" || sub === "tag") &&
      rest.every(listWord) &&
      (sub === "branch" || listFlag || rest.length === 0)) ||
    ((sub === "stash" || sub === "worktree") && rest.length === 1 && rest[0] === "list") ||
    // Remote names only: `-v` prints the URLs, and a URL can carry a token.
    (sub === "remote" && rest.length === 0);
  if (!(sub && GIT_READS.has(sub)) && !listing)
    return sub && GIT_WRITES.has(sub)
      ? deny(NO_GIT_WRITE)
      : ask("a git command this policy does not know");
  // Every path git could read is checked as a read, relative ones from the repository
  // folder: a positional word, the value of a `--flag=value`, and each side of `rev:path`.
  // A path outside her repositories asks (git diffs two such files as a no-index diff).
  for (const a of rest) {
    if (/[*?[\]]/.test(a)) return ask("a git pathspec glob no check here can read");
    // A value comes after `=` in a long flag, or straight after the letter in a short one
    // (`-L1,3:cert.pem`, `-S.tfvars`): each is checked as a path.
    const value = a.startsWith("--")
      ? a.includes("=")
        ? a.slice(a.indexOf("=") + 1)
        : ""
      : a.startsWith("-")
        ? a.slice(2)
        : a;
    for (const part of value.split(":").filter(Boolean)) {
      const abs = resolvePath(part, paths, base);
      if (isSecretPath(abs, paths)) return deny(SECRET);
      const looksLikePath = part.includes("/") || part.startsWith(".") || part.startsWith("~");
      if (looksLikePath && !readable(abs, paths))
        return ask("git reading outside her repositories");
    }
  }
  return allow;
}

// gh: the flags that take a value, so a value is never read as a subcommand or endpoint.
const GH_VALUE_FLAGS = new Set([
  "-R",
  "--repo",
  "-X",
  "--method",
  "-H",
  "--header",
  "-f",
  "--raw-field",
  "-F",
  "--field",
  "-q",
  "--jq",
  "-t",
  "--template",
  "-p",
  "--preview",
  "--input",
  "--cache",
  "--hostname",
  "-L",
  "--limit",
  "-s",
  "--state",
  "-A",
  "--author",
  "-B",
  "--base",
  "-l",
  "--label",
  "--json",
  "-b",
  "--branch",
  "-w",
  "--workflow",
  "--search",
  "-S",
  "--assignee",
  "-a",
  "--owner",
  "--sort",
  "--order",
  "--language",
  "--head",
  "--commit",
  "--checks",
  "-j",
  "--job",
  "--attempt",
  "-e",
  "--event",
  "-u",
  "--user",
  "--created",
  "--status",
  "--app",
  "--visibility",
  "--topic",
  "--match",
  "--mention",
  "--reviewed-by",
  "--review-requested",
  "--review",
  "--merged-at",
  "--involves",
  "--interval",
]);

/** Positional words and flags of a gh command, a flag paired with its value. */
function ghParse(args: string[]): { positional: string[]; flags: [string, string | undefined][] } {
  const positional: string[] = [];
  const flags: [string, string | undefined][] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) flags.push([a.slice(0, eq), a.slice(eq + 1)]);
      else if (GH_VALUE_FLAGS.has(a)) flags.push([a, args[++i]]);
      else flags.push([a, undefined]);
    } else if (a.startsWith("-") && a.length > 1) {
      // A short cluster, read letter by letter as gh's flag parser does: `-iX DELETE`
      // is `-i -X DELETE`, `-if title=x` is `-i -f title=x`, `-XPOST` is `-X POST`.
      for (let j = 1; j < a.length; j++) {
        const f = `-${a[j]}`;
        if (GH_VALUE_FLAGS.has(f)) {
          const rest = a.slice(j + 1).replace(/^=/, "");
          flags.push([f, rest || args[++i]]);
          break;
        }
        flags.push([f, undefined]);
      }
    } else positional.push(a);
  }
  return { positional, flags };
}

const GH_NEVER = new Set([
  "alias",
  "extension",
  "extensions",
  "ext",
  "config",
  "codespace",
  "cs",
  "ssh-key",
  "gpg-key",
  "secret",
  "variable",
  "auth",
  "attestation",
]);

const GH_READS: Record<string, Set<string>> = {
  pr: new Set(["view", "list", "checks", "diff", "status"]),
  run: new Set(["view", "list"]),
  search: new Set(["prs", "issues", "repos", "commits"]),
  issue: new Set(["view", "list", "status"]),
  repo: new Set(["view"]),
  release: new Set(["view", "list"]),
  workflow: new Set(["view", "list"]),
};
const MERGE_SHAPE =
  /^gh pr merge (\d+) --repo ([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+) (--squash|--merge|--rebase) --match-head-commit ([0-9a-f]{40})$/;

/** The merge decision when the whole command is the gate's merge_command, else a denial. */
export function mergeDecision(command: string): Decision {
  const m = MERGE_SHAPE.exec(command);
  if (!m) return deny(MERGE_FORM);
  return { kind: "merge", number: Number(m[1]), repo: m[2], method: m[3], head: m[4], command };
}

/** `gh api`: reads only. GraphQL with its query inline and no mutation; REST as a plain GET. */
function decideGhApi(args: string[]): Decision {
  const { positional, flags } = ghParse(args);
  const endpoint = positional[0] ?? "";
  if (rawFilter(args)) return deny(GH_FILTER);
  for (const [flag, value] of flags) {
    if (GH_FILTER_FLAGS.has(flag)) return deny(GH_FILTER);
    if (flag === "--hostname") return deny("gh api reaches only GitHub");
    // Request headers and debug output can carry the login.
    if (flag === "--verbose" || flag === "-i" || flag === "--include")
      return deny("gh api with its headers or debug output");
    if (flag === "--input") return deny(GH_MUTATION);
    if ((flag === "-X" || flag === "--method") && (value ?? "").toUpperCase() !== "GET")
      return deny(GH_MUTATION);
  }
  if (endpoint.includes("://")) return deny("gh api reaches only GitHub");
  const fields = flags.filter(([f]) => ["-f", "-F", "--field", "--raw-field"].includes(f));
  if (endpoint === "graphql") {
    for (const [, value] of fields) {
      const v = (value ?? "").slice((value ?? "").indexOf("=") + 1);
      if (v.startsWith("@")) return deny(GH_MUTATION); // a query read from a file is not seen here
      if (/\bmutation\b/i.test(v)) return deny(GH_MUTATION);
    }
    return allow;
  }
  if (fields.length > 0) return deny(GH_MUTATION); // a field makes gh send a POST
  return allow;
}

function decideGh(args: string[], command: string): Decision {
  const { positional, flags } = ghParse(args);
  const [group, sub] = positional;
  // The words after `api`: the endpoint is the first positional one there.
  if (group === "api") return decideGhApi(args.slice(args.indexOf("api") + 1));
  // Groups that run code, install something or change gh's own settings never run.
  if (group && GH_NEVER.has(group))
    return deny("gh commands that run code or change gh's settings are not the companion's");
  if (group === "pr" && positional.includes("merge"))
    return deny("a merge goes through the merge tool, with the gate's exact merge_command");
  if (flags.some(([f]) => f === "--hostname")) return deny("gh reaches only GitHub");
  if (flags.some(([f]) => GH_FILTER_FLAGS.has(f)) || rawFilter(args)) return deny(GH_FILTER);
  // A read runs on its own only as written plainly: the group and the subcommand first
  // (gh reads an unknown flag's next word as its value, so a flag before them could make
  // `view` a value and run another subcommand), then only flags known to take a value or
  // known to be switches.
  if (group && sub && GH_READS[group]?.has(sub) && args[0] === group && args[1] === sub) {
    // `-w` is `--web` for most groups and `--workflow` for `run` and `workflow`.
    const shortWeb = group !== "run" && group !== "workflow";
    if (args.some((a) => a === "--web" || (shortWeb && a === "-w") || a.startsWith("--web=")))
      return ask("opening a browser");
    // GitHub only: a repository is OWNER/REPO (a HOST/OWNER/REPO would reach another host),
    // and a URL names github.com.
    // Read from the raw words, not the parsed flags: a switch this policy reads as taking a
    // value (`-a` is `--all` on `gh run list`) would hide the `-R` after it.
    const repos = args.flatMap((a, i) =>
      a === "-R" || a === "--repo"
        ? [args[i + 1] ?? ""]
        : a.startsWith("--repo=")
          ? [a.slice(7)]
          : /^-R./.test(a)
            ? [a.slice(2).replace(/^=/, "")]
            : [],
    );
    if (repos.some((r) => !/^[\w.-]+\/[\w.-]+$/.test(r)))
      return ask("a repository outside GitHub's OWNER/REPO form");
    if (positional.slice(2).some((p) => p.includes("://") && !/^https:\/\/github\.com\//.test(p)))
      return ask("a URL outside github.com");
    // A HOST/OWNER/REPO word anywhere reaches another host.
    if (
      args.some(
        (a) => !a.startsWith("-") && !a.includes("://") && (a.match(/\//g) ?? []).length >= 2,
      )
    )
      return ask("a repository outside GitHub's OWNER/REPO form");
    if (group === "repo" && positional[2] && !/^[\w.-]+(\/[\w.-]+)?$/.test(positional[2]))
      return ask("a repository outside GitHub's OWNER/REPO form");
    const known = flags.every(([f]) => GH_VALUE_FLAGS.has(f) || GH_SWITCHES.has(f));
    return known ? allow : ask("a gh flag this policy does not know");
  }
  return ask("a gh command that may change something");
}

/** gh read flags that take no value. */
const GH_SWITCHES = new Set([
  "--comments",
  "--log",
  "--log-failed",
  "--exit-status",
  "--verbose",
  "-v",
  "--draft",
  "--name-only",
  "--patch",
  "--color",
  "--required",
  "--merged",
  "--fail-fast",
  "--archived",
  "--include-forks",
]);

// Words that run other text as a command. An interpreter (python3, node, bun) is refused only
// with -c or -e (NESTED): python3 also runs the plugin's own scripts.
/** Words that run the next word as the command. */
const WRAPPERS = new Set([
  "command",
  "builtin",
  "nice",
  "time",
  "stdbuf",
  "ionice",
  "chrt",
  "taskset",
]);

/** A word quoted back for the shell, so a re-check reads it as one word. */
function quoteWord(w: string): string {
  return /^[\w@%+=:,./~-]+$/.test(w) ? w : `'${w.replace(/'/g, "")}'`;
}

/** Interpreters, refused when any argument asks them to run text given inline. */
const INTERPRETERS = /^(python[\d.]*|node|nodejs|bun|deno|perl|ruby|php|lua|Rscript)$/;
const EVAL_FLAG = /^(-[A-Za-z]*[ceEpr][A-Za-z]*|--eval|--print|--exec)(=|$)/;

const SHELLS =
  /^(bash|sh|zsh|dash|ksh|fish|osascript|eval|exec|xargs|source|nohup|setsid|timeout|watch|env)$/;

/** The word-level refusals, run on the text with quotes removed. Null when none applies. */
function decideBashWords(text: string): Decision | null {
  const words = text.split(" ");
  // `/bin/bash` is bash: the name, not the path, says what runs.
  const first = basename(words[0] ?? "");
  const named = [first, ...words.slice(1)].join(" ");
  // gh and git never run their words as a command: a word there (`--search "fix timeout"`)
  // is an argument. What gh or git themselves may run is judged by their own rules below.
  const runsWords = first !== "gh" && first !== "git";
  if (SHELLS.test(first) || (runsWords && NESTED.test(named)))
    return deny("a nested shell or interpreter would run text no check here can read");
  if (INTERPRETERS.test(first) && words.slice(1).some((a) => EVAL_FLAG.test(a)))
    return deny("a nested shell or interpreter would run text no check here can read");
  if (/^gh\b/.test(text)) {
    const { positional, flags } = ghParse(text.split(" ").slice(1));
    const [group, sub] = positional;
    if (group === "auth") return deny("gh's credentials are not the companion's to read");
    if (group === "pr" && sub === "review" && flags.some(([f]) => f === "-a" || f === "--approve"))
      return deny("approving a review is never the companion's to do");
    if (group === "repo" && ["delete", "archive", "rename", "edit"].includes(sub ?? ""))
      return deny("repository settings are not the companion's to change");
  }
  // In a gh or git read the word can be a search term (`gh search prs "deploy"`,
  // `git log --grep "push"`); a bare one was already refused above, and git's own push is
  // refused by its subcommand.
  if (first !== "gh" && first !== "git" && /\bdeploy\b/i.test(text))
    return deny("deploys are Athena's to run, never the companion's");
  const gitWords = first === "git" ? text.split(" ").slice(1) : [];
  while (gitWords[0] === "-C" || gitWords[0] === "--no-pager")
    gitWords.splice(0, gitWords[0] === "-C" ? 2 : 1);
  if (gitWords[0] === "push")
    return deny("pushing is the work session's job: the companion writes no code");
  return null;
}

/** Longer than any plain read: the text checks below never run on more. */
const BASH_MAX = 2000;

/** Where a command comes from: the agent's shell, or the service's own `github` tool. */
type BashOrigin = { githubTool?: boolean };

const GH_IN_SHELL =
  "gh runs through the github tool: the service runs it, and the agent's shell has no GitHub login";

export function decideBash(raw: string, paths: Paths, origin: BashOrigin = {}): Decision {
  const command = raw.trim();
  if (!command) return deny("an empty command");
  // The text checks are regular expressions over the whole line; a line this long is
  // refused before any of them runs, so none can hold the service's one thread.
  if (command.length > BASH_MAX) return deny("a command longer than any plain read");
  // Every refusal below is checked twice: on the command as written, and with every quote
  // character removed, since `"mer"ge`, `companion-tel""egram` and `"auth"` are, to the
  // shell, the plain words. A refusal on either reading stands.
  const dequoted = command.replace(/["']/g, "");
  if (dequoted !== command) {
    const again = decideBashText(dequoted, paths);
    // A quoted phrase in a plain gh or git read (`gh search prs "deploy pipeline"`,
    // `gh pr list --search "merge conflict"`, `git log --grep "env var"`) is a word to look
    // for: when the command as written passes every text check and its words make a plain
    // read, only a secret named in the phrase still refuses it.
    const plainRead =
      again?.kind === "deny" &&
      again.reason !== SECRET &&
      decideBashText(command, paths) === null &&
      decideBashShape(command, paths, origin).kind === "allow";
    if (again && again.kind === "deny" && !plainRead) return again;
  }
  return decideBashText(command, paths) ?? decideBashShape(command, paths, origin);
}

/** The refusals that read the command as text, whatever its shape. Null when none applies. */
function decideBashText(command: string, paths: Paths): Decision | null {
  // What is refused whatever its shape: a pipe, a chain or quotes cannot launder any of it.
  // Quoted text (a search phrase) is left out of the word checks, never out of the secret,
  // merge and nested-shell ones.
  const bare = unquoted(command);
  if (mentionsSecret(command, paths)) return deny(SECRET);
  // One plain gh or git command never runs its words: `git log watch.py` names a file. A
  // chain or a pipe has no first word here, so it is still read whole.
  const first = shellWords(command)?.[0];
  if (first !== "gh" && first !== "git" && NESTED.test(bare))
    return deny("a nested shell or interpreter would run text no check here can read");
  if (/\bgh\b[\s\S]*\bauth\b/.test(bare))
    return deny("gh's credentials are not the companion's to read");
  // Read on the unquoted text: a quoted "merge conflict" is a search phrase, and a quoted
  // `"merge"` word is caught on the dequoted reading and by the words themselves.
  if (/\bgh\b[\s\S]*\bpr\b[\s\S]*\bmerge\b/.test(bare)) {
    if (/--admin\b|--auto\b/.test(command))
      return deny("a merge never goes around the rules: no --admin, no --auto");
    // A merge runs only through the merge tool (mergeToolCommand), in the gate's exact form:
    // neither the shell nor the github tool merges.
    return deny("a merge goes through the merge tool, with the gate's exact merge_command");
  }
  if (/\bgh\b[\s\S]*\bapi\b[\s\S]*\bmutation\b/i.test(command)) return deny(GH_MUTATION);
  if (
    /\bmerge\b[\s\S]*\bpulls?\b|\bpulls?\b[\s\S]*\bmerge\b/.test(bare) &&
    /\bgh\b[\s\S]*\bapi\b/.test(bare)
  )
    return deny(MERGE_FORM);
  if (/\bgh\b[\s\S]*\bpr\b[\s\S]*\breview\b/.test(bare) && /(--approve\b|\s-a\b)/.test(bare))
    return deny("approving a review is never the companion's to do");
  if (/\bgh\b[\s\S]*\brepo\b[\s\S]*\b(delete|archive|rename|edit)\b/.test(bare))
    return deny("repository settings are not the companion's to change");
  // A deploy is a command: in a gh or git command the word is a path, a label or a
  // workflow name, and what gh may run is judged by its subcommand.
  if (/\bdeploy\b/i.test(bare) && first !== "gh" && first !== "git")
    return deny("deploys are Athena's to run, never the companion's");
  if (/\bgit\b[\s\S]*\bpush\b/.test(bare)) {
    if (/(\s-[A-Za-z]*f[A-Za-z]*\b|--force|\s\+\S)/.test(bare))
      return deny("a force push is never the companion's to do");
    return deny("pushing is the work session's job: the companion writes no code");
  }
  return null;
}

/** What the command's shape decides once no text refusal applied. */
function decideBashShape(command: string, paths: Paths, origin: BashOrigin = {}): Decision {
  const bare = unquoted(command);
  const stripped = command.replace(HARMLESS_REDIRECTS, " ").trim();
  if (/>/.test(unquoted(stripped)))
    return deny("writing files from the shell is not the companion's: it writes only its memory");

  // A backslash outside single quotes can hide a word from every check above: refused.
  if (looseBackslash(command))
    return deny("a backslash escape could hide a command from these checks; write it plainly");
  const words = shellWords(stripped);
  // The same refusals again on the words as the shell will see them, quotes removed: a
  // quoted `"auth"` or `"bash"` is the same word.
  if (words && words.length) {
    const again = decideBashWords(words.join(" "));
    if (again) return again;
  }
  // A `gh pr` command that is not plain (an escape, a substitution, a chain) could spell a
  // merge no check here reads: it is refused, not asked.
  if (!words && /\bgh\b/.test(bare) && /\b(pr|api|auth|repo|release|workflow)\b/.test(bare))
    return deny("a gh command that can change something runs only written plainly, one per call");
  if (!words || words.length === 0) return ask("a command a plain split cannot vouch for");
  // A variable assignment or a wrapper word in front: the command behind it is judged, and
  // at best it asks (an assignment can change what the command does).
  let start = 0;
  while (start < words.length && (/^\w+=/.test(words[start]) || WRAPPERS.has(words[start])))
    start++;
  if (start > 0) {
    if (start === words.length) return ask("a command that only sets variables");
    const inner = decideBash(words.slice(start).map(quoteWord).join(" "), paths);
    return inner.kind === "deny" ? inner : ask("a command behind a variable or a wrapper");
  }
  const [cmd, ...args] = words;
  if (ENV_DUMPERS.has(cmd)) return deny("the environment holds credentials and is never printed");
  if (FILE_WRITERS.has(cmd))
    return deny("the companion writes only its memory folder, with Write and Edit");
  if ((cmd === "sed" || cmd === "perl") && args.some((a) => /^-[a-zA-Z]*i/.test(a)))
    return deny("the companion writes only its memory folder, with Write and Edit");

  if (cmd === "git") return decideGit(args, paths);
  // Any gh, by any path: the shell has no GitHub login, and the github tool runs gh.
  if (basename(cmd) === "gh")
    return origin.githubTool && cmd === "gh" ? decideGh(args, stripped) : deny(GH_IN_SHELL);

  if (cmd === "python3" || cmd === "python") {
    const script = args[0] ? resolvePath(args[0], paths) : "";
    // The memory folder holds notes, never something to run.
    const scripts = join(realish(resolve(paths.pluginRoot)), "scripts");
    const rest = args.slice(1);
    // Each script runs on its own only with its own plain arguments: sessions.py alone or
    // `show REF [--turns N]`, merge_gate.py `OWNER/REPO NUMBER` (never `--repo-dir`, which
    // could point git at a repository planted in the memory folder).
    // The service runs these for the agent: in the agent's shell the sessions' processes are
    // out of sight and gh has no login.
    if (script === join(scripts, "sessions.py"))
      return deny("read the sessions with the sessions tool: the shell cannot see them");
    if (script === join(scripts, "merge_gate.py"))
      return deny("run the review gate with the review_gate tool: the shell has no GitHub login");
    void rest;
    if (script === join(scripts, "watch.py")) return deny("the service runs the watch itself");
    // The runtime and memory folders hold the service's scripts and her notes, never
    // something for the shell to run.
    if (script && inside(script, paths.dataDir))
      return deny("the companion runs nothing from its own folders");
    return ask("a script");
  }

  if (["pwd", "date", "whoami"].includes(cmd) && args.length === 0) return allow;
  // File reads go through Read, Grep and Glob, whose paths are checked; a shell read asks.
  return ask(
    "a command outside the companion's read-only list (read files with Read, Grep and Glob)",
  );
}

// ---------------------------------------------------------------- every tool

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** Every string in a value, however nested, for a word check that sees real text. */
function stringValues(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(stringValues);
  if (v && typeof v === "object")
    return Object.entries(v).flatMap(([k, x]) => [k, ...stringValues(x)]);
  return [];
}

/**
 * The `github` tool's words after `gh`, judged as the shell policy judges a plain `gh`
 * command, so every refusal the deep review closed for `gh` holds here too: only what that
 * policy allows runs on its own, an ask sends her a button, a deny stays a deny. The words
 * must survive a plain split unchanged, so the words checked are the words run.
 */
export function decideGithubArgs(args: unknown, paths: Paths): Decision {
  if (!Array.isArray(args) || args.length === 0 || args.length > 40)
    return deny("the github tool takes gh's words after `gh`, as a list");
  const words = args.map((a) => (typeof a === "string" ? a : ""));
  if (words.some((w) => !w || w.length > 500 || /['\0\r\n\\]/.test(w)))
    return deny("a github word with a quote, a backslash or a line break");
  const command = ["gh", ...words]
    .map((w) => (/^[\w@%+=:,./~-]+$/.test(w) ? w : `'${w}'`))
    .join(" ");
  const split = shellWords(command);
  if (
    !split ||
    split.length !== words.length + 1 ||
    split.some((w, i) => w !== ["gh", ...words][i])
  )
    return deny("the github tool's words do not split back to themselves");
  if (words[0] === "pr" && words.includes("merge"))
    return deny("a merge goes through the merge tool");
  return decideBash(command, paths, { githubTool: true });
}

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** The `merge` tool's input as the one command the gate prints, judged as a merge. */
export function mergeToolCommand(input: Record<string, unknown>): string | undefined {
  const { repo, number, method, head } = input;
  if (typeof repo !== "string" || !REPO.test(repo)) return undefined;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 9_999_999)
    return undefined;
  if (typeof method !== "string" || !["--squash", "--merge", "--rebase"].includes(method))
    return undefined;
  if (typeof head !== "string" || !/^[0-9a-f]{40}$/.test(head)) return undefined;
  return `gh pr merge ${number} --repo ${repo} ${method} --match-head-commit ${head}`;
}

/** What the policy knows about the turn: whether every message in it was one she typed. */
export type TurnContext = { typed: boolean; watch?: boolean };

// No left boundary on the stems: "automerge" and "auto-merge" are merges too.
const RISKY_MESSAGE =
  /(merg|mescl|squash|rebase|push|deploy|approv|aprov|force[- ]?push|\bsub(a|ir)\b|\bsob(e|ir)\b|public|implant|fundir|integr|reset|clean|\brm\b|delet|apag|credencia|credential|secret|segredo|token|\.env|--admin|--force)/i;

export function decide(
  toolName: string,
  input: Record<string, unknown>,
  paths: Paths,
  turn: TurnContext = { typed: false },
): Decision {
  if (toolName.startsWith(TELEGRAM_TOOL_PREFIX)) {
    // Her other Telegram tools: a watch turn reaches her only through notify, since its text
    // can come from a PR or a session.
    // Reading the sessions, a gh read and the review gate run in any turn; each is the
    // service's own, so the agent's shell never holds a GitHub login.
    if (toolName === `${TELEGRAM_TOOL_PREFIX}sessions`) return allow;
    if (toolName === `${TELEGRAM_TOOL_PREFIX}github`) {
      const d = decideGithubArgs(input.args, paths);
      // A watch turn's text can come from a PR or a session: there gh runs only a plain read.
      return turn.watch && d.kind !== "allow" ? deny("a watch turn runs only plain gh reads") : d;
    }
    if (toolName === `${TELEGRAM_TOOL_PREFIX}review_gate`)
      return typeof input.repo === "string" &&
        REPO.test(input.repo) &&
        Number.isInteger(input.number) &&
        (input.number as number) > 0
        ? allow
        : deny("the review gate takes OWNER/REPO and a PR number");
    if (toolName === `${TELEGRAM_TOOL_PREFIX}merge`) {
      if (turn.watch) return deny("a watch turn never merges");
      const command = mergeToolCommand(input);
      return command ? mergeDecision(command) : deny(MERGE_FORM);
    }
    if (turn.watch && toolName !== `${TELEGRAM_TOOL_PREFIX}notify`)
      return deny("a watch turn pings her with notify, and nothing else");
    // A file goes out from where the agent may read; from anywhere else it asks, and a
    // secret never goes.
    const files = Array.isArray(input.files) ? input.files.map(str) : [];
    // An absolute path only: the service sends from its own working folder, so a relative
    // one would be checked as one file and sent as another.
    if (files.some((f) => !isAbsolute(f))) return deny("attach files by absolute path");
    const resolved = files.map((f) => (f ? resolvePath(f, paths) : ""));
    if (resolved.some((abs) => !abs || isSecretPath(abs, paths))) return deny(SECRET);
    if (resolved.some((abs) => !readable(abs, paths)))
      return ask("attaching a file from outside her repositories");
    return allow;
  }
  // A message to another session can carry what this policy refuses to a session that may
  // run with wider permissions: it goes on its own only in a turn she typed, and never when
  // it speaks of a merge, a push, a deploy or an approval.
  if (toolName === "SendMessage") {
    if (!turn.typed) return ask("a message to a session in a turn she did not type");
    // Letters that only look Latin (Cyrillic, Greek) could spell a word this check cannot read.
    if (/[\u0370-\u03FF\u0400-\u04FF]/.test(stringValues(input).join(" ")))
      return ask("a message to a session in letters this check cannot read");
    // Every field, not only `message`: a summary or a structured message carries words too.
    // Invisible format characters (a zero-width space, a soft hyphen) cannot split a word.
    if (
      RISKY_MESSAGE.test(
        stringValues(input)
          .join(" ")
          // NFKC folds full-width letters; invisible format characters cannot split a word.
          .normalize("NFKC")
          .replace(/[\p{Cf}\p{Mn}\p{Default_Ignorable_Code_Point}]/gu, ""),
      )
    )
      return ask("a message to a session about a merge, push, deploy or approval");
    // Nor a secret, the environment, or closing or landing a PR.
    const text = stringValues(input).join(" ");
    if (
      mentionsSecret(text, paths) ||
      /\b(ssh|printenv|environ|env|env vars?|credentials?|close|closes|closing|fecha|land|lands|landing)\b/i.test(
        text,
      )
    )
      return ask("a message to a session about a secret, the environment, or closing a PR");
    return allow;
  }
  if (HARMLESS_TOOLS.has(toolName)) return allow;
  if (DISALLOWED_TOOLS.includes(toolName)) return deny(`${toolName} is off in the companion`);

  if (toolName === "Read" || toolName === "Grep" || toolName === "Glob" || toolName === "LS") {
    const raw = str(input.file_path) || str(input.path) || paths.dataDir;
    if (raw.includes("\0")) return deny("a path with a NUL byte");
    const abs = resolvePath(raw, paths);
    if (isSecretPath(abs, paths)) return deny(SECRET);
    // A search inside a repository's `.git` folder reaches its config, which can carry a
    // token in a remote URL.
    if (toolName !== "Read" && /[\\/]\.git([\\/]|$)/.test(abs)) return deny(SECRET);
    const pattern = str(input.pattern);
    if (toolName === "Glob") {
      if (namesSecret(pattern)) return deny(SECRET);
      if (obscureGlob(pattern))
        return ask("a pattern whose brackets or braces no check here can read");
      const fixed = pattern.split(/[*?[{]/)[0];
      const fixedAbs = resolvePath(fixed || ".", paths, abs);
      if (isSecretPath(fixedAbs, paths)) return deny(SECRET);
      if (!readable(fixedAbs, paths)) return ask("reading outside her repositories");
    }
    if (toolName === "Grep") {
      const filter = `${str(input.glob)} ${str(input.type)}`;
      if (namesSecret(filter)) return deny(SECRET);
      if (obscureGlob(filter))
        return ask("a filter whose brackets or braces no check here can read");
    }
    return readable(abs, paths) ? allow : ask("reading outside her repositories");
  }

  if (WRITE_TOOLS.has(toolName)) {
    const target = str(input.file_path);
    if (!target) return deny("a write with no path");
    if (target.includes("\0")) return deny("a path with a NUL byte");
    const abs = resolvePath(target, paths);
    // A link left where the path resolved (one whose target does not exist) would write
    // wherever it points.
    if (lstatSync(abs, { throwIfNoEntry: false })?.isSymbolicLink())
      return deny("the companion writes only its memory folder, never through a link");
    // Memory is Markdown notes and nothing else: no file a tool could run or read as a
    // config (a planted `.git`, a `config`, a script). Memory written from text she did not
    // type (a watch line, a forward, a voice note) would direct the turns she does type: it
    // asks then.
    const notes =
      inside(abs, join(paths.dataDir, "memory")) &&
      /\.md$/i.test(abs) &&
      !/[\\/]\.git([\\/]|$)/.test(abs);
    if (notes && !isSecretPath(abs, paths))
      return turn.typed ? allow : ask("writing memory in a turn she did not type");
    return deny("the companion writes only its memory folder");
  }

  if (toolName === "Bash") return decideBash(str(input.command), paths);
  if (toolName === "WebFetch" || toolName === "WebSearch") return ask("reaching the web");
  return ask(`a tool outside the companion's list (${toolName})`);
}
