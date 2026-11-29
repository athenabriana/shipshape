import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  decide,
  decideBash,
  shellWords,
  staticDenyRules,
  unquoted,
  type Decision,
  type Paths,
} from "../permissions.ts";

function setup(): Paths {
  const home = mkdtempSync(join(tmpdir(), "companion-perm-"));
  const paths: Paths = {
    home,
    stateDir: join(home, ".local", "state", "companion-telegram"),
    dataDir: join(home, ".local", "share", "companion"),
    pluginRoot: join(home, ".claude", "plugins", "cache", "shipshape", "companion", "0.3.0"),
    readRoots: [join(home, "Workspaces")],
  };
  for (const d of [
    join(paths.stateDir, "inbox"),
    join(paths.dataDir, "memory"),
    join(paths.pluginRoot, "scripts"),
    join(home, "Workspaces", "repo", ".git"),
    join(home, ".ssh"),
    join(home, ".config", "gh"),
  ])
    mkdirSync(d, { recursive: true });
  writeFileSync(join(paths.stateDir, ".env"), "TELEGRAM_BOT_TOKEN=1:x\n");
  return paths;
}

const P = setup();
const kind = (d: Decision) => d.kind;
// A plain `gh` command is judged as the github tool runs it (the service's own gh); the
// agent's shell refuses gh outright, which "gh in the shell" below pins.
const bash = (c: string) => {
  const words = c.startsWith("gh ") ? shellWords(c) : null;
  return words
    ? kind(decide("mcp__telegram__github", { args: words.slice(1) }, P))
    : kind(decideBash(c, P));
};
const repo = join(P.home, "Workspaces", "repo");

describe("reads", () => {
  test("her repositories, the plugin, the memory and the inbox read without asking", () => {
    expect(kind(decide("Read", { file_path: join(repo, "a.ts") }, P))).toBe("allow");
    expect(kind(decide("Read", { file_path: "~/Workspaces/repo/README.md" }, P))).toBe("allow");
    expect(kind(decide("Read", { file_path: join(P.pluginRoot, "persona.md") }, P))).toBe("allow");
    expect(kind(decide("Read", { file_path: "memory/prefs.md" }, P))).toBe("allow");
    expect(kind(decide("Read", { file_path: join(P.stateDir, "inbox", "1-a.jpg") }, P))).toBe(
      "allow",
    );
    expect(kind(decide("Grep", { pattern: "x" }, P))).toBe("allow");
    expect(kind(decide("Glob", { pattern: "**/*.ts", path: join(P.home, "Workspaces") }, P))).toBe(
      "allow",
    );
  });

  test("credentials are denied, the state folder above all", () => {
    for (const f of [
      join(P.stateDir, ".env"),
      join(P.stateDir, "access.json"),
      join(P.stateDir, "sessions.json"),
      join(P.home, ".ssh", "id_ed25519"),
      join(P.home, ".config", "gh", "hosts.yml"),
      join(P.home, ".claude", ".credentials.json"),
      join(P.home, ".claude", "sessions", "123.abc.key"),
      join(P.home, ".claude", "projects", "-x", "s.jsonl"),
      join(repo, ".env"),
      join(repo, ".env.local"),
      join(repo, "server.pem"),
      join(repo, ".npmrc"),
      join(repo, ".netrc"),
      join(repo, "config", "secrets.yml"),
      join(repo, ".git", "config"),
      join(repo, ".GIT", "CONFIG"),
      join(repo, ".git", "modules", "sub", "config"),
      join(repo, ".git", "worktrees", "wt", "config.worktree"),
      join(repo, "deploy", "prod.env"),
      join(repo, "infra", "terraform.tfvars"),
      "/proc/self/environ",
      "~/.netrc",
    ])
      expect([f, kind(decide("Read", { file_path: f }, P))]).toEqual([f, "deny"]);
    expect(kind(decide("Grep", { pattern: "TOKEN", path: P.stateDir }, P))).toBe("deny");
    expect(kind(decide("Glob", { pattern: `${P.home}/.ssh/*` }, P))).toBe("deny");
    expect(kind(decide("Glob", { pattern: "../../../.ssh/*" }, P))).toBe("deny");
    expect(kind(decide("Glob", { pattern: "**/.env*", path: repo }, P))).toBe("deny");
    expect(kind(decide("Read", { file_path: join(repo, ".dev.vars") }, P))).toBe("deny");
    expect(kind(decide("Read", { file_path: join(repo, "infra", "prod.tfstate") }, P))).toBe(
      "deny",
    );
    // Brackets or braces could spell a secret's name: they ask, never pass silently.
    expect(kind(decide("Glob", { pattern: "**/.e[n]v", path: repo }, P))).toBe("ask");
    expect(kind(decide("Grep", { pattern: "x", glob: "*.{e,n}v", path: repo }, P))).toBe("ask");
    expect(kind(decide("Grep", { pattern: "x", glob: "**/.env*" }, P))).toBe("deny");
    expect(kind(decide("Grep", { pattern: "x", glob: "**/.npmrc", path: repo }, P))).toBe("deny");
  });

  test("a symlink into a secret folder is a secret", () => {
    const link = join(repo, "innocent");
    symlinkSync(join(P.home, ".ssh"), link);
    expect(kind(decide("Read", { file_path: join(link, "backup") }, P))).toBe("deny");
  });

  test("credential files by name, and a secrets folder, are denied in her repositories", () => {
    for (const f of [
      ".pgpass",
      ".htpasswd",
      ".vault-token",
      "kubeconfig",
      "AuthKey_ABC.p8",
      "k.ppk",
      "v.kdbx",
      "secrets/prod.txt",
    ])
      expect([f, kind(decide("Read", { file_path: join(repo, f) }, P))]).toEqual([f, "deny"]);
    expect(kind(decide("Grep", { pattern: "x", path: repo, glob: "*.p8" }, P))).toBe("deny");
  });

  test("a search inside a repository's .git folder is denied", () => {
    expect(kind(decide("Grep", { pattern: "url", path: join(repo, ".git") }, P))).toBe("deny");
    expect(kind(decide("Glob", { pattern: "*", path: join(repo, ".git") }, P))).toBe("deny");
  });

  test("anything else outside her repositories asks", () => {
    expect(kind(decide("Read", { file_path: "/etc/hosts" }, P))).toBe("ask");
    expect(kind(decide("Read", { file_path: join(P.home, "Documents", "x.txt") }, P))).toBe("ask");
  });
});

describe("writes", () => {
  test("only Markdown notes in the memory folder, and only in a turn she typed", () => {
    const typed = { typed: true };
    expect(
      kind(decide("Write", { file_path: join(P.dataDir, "memory", "prefs.md") }, P, typed)),
    ).toBe("allow");
    expect(kind(decide("Edit", { file_path: "memory/follow.md" }, P, typed))).toBe("allow");
    // From a watch line or a forward, a note could become a standing instruction: it asks.
    expect(kind(decide("Write", { file_path: "memory/prefs.md" }, P))).toBe("ask");
    // A planted repository (a gitfile, a config with fsmonitor) is never memory.
    for (const f of [
      "memory/.git",
      "memory/repo/config",
      "memory/repo/HEAD",
      "memory/x.sh",
      "memory/.git/notes.md",
    ])
      expect([f, kind(decide("Write", { file_path: f }, P, typed))]).toEqual([f, "deny"]);
    expect(kind(decide("Write", { file_path: join(repo, "a.ts") }, P))).toBe("deny");
    expect(kind(decide("Write", { file_path: join(P.stateDir, "access.json") }, P))).toBe("deny");
    expect(kind(decide("Write", { file_path: "memory/../../../../.bashrc" }, P))).toBe("deny");
    expect(kind(decide("Edit", { file_path: join(P.dataDir, "watch.json") }, P))).toBe("deny");
    expect(kind(decide("Write", {}, P))).toBe("deny");
  });

  test("a path with a NUL byte is denied, never thrown on", () => {
    expect(kind(decide("Write", { file_path: "memory/x.md\u0000.sh" }, P, { typed: true }))).toBe(
      "deny",
    );
    expect(kind(decide("Read", { file_path: "memory/x.md\u0000" }, P))).toBe("deny");
  });

  test("a link in memory is never written through, even one whose target is missing", () => {
    const link = join(P.dataDir, "memory", "dangle.md");
    symlinkSync(join(P.home, ".ssh", "missing_key"), link);
    expect(kind(decide("Write", { file_path: link }, P, { typed: true }))).toBe("deny");
  });
});

describe("attachments", () => {
  test("a relative path never goes: it is checked here and sent from elsewhere", () => {
    expect(
      kind(decide("mcp__telegram__reply", { text: "x", files: ["../../.credentials.json"] }, P)),
    ).toBe("deny");
    expect(kind(decide("mcp__telegram__reply", { text: "x", files: ["notes.md"] }, P))).toBe(
      "deny",
    );
  });

  test("a file goes out from where it may be read; a secret never does", () => {
    const reply = "mcp__telegram__reply";
    expect(kind(decide(reply, { text: "oi" }, P))).toBe("allow");
    expect(kind(decide(reply, { text: "x", files: [join(repo, "a.png")] }, P))).toBe("allow");
    expect(kind(decide(reply, { text: "x", files: ["/tmp/x.pdf"] }, P))).toBe("ask");
    for (const f of [
      join(P.home, ".ssh", "id_ed25519"),
      join(P.home, ".config", "gh", "hosts.yml"),
      join(P.stateDir, ".env"),
      join(repo, ".env"),
    ])
      expect(kind(decide("mcp__telegram__notify", { text: "x", files: [f] }, P))).toBe("deny");
  });
});

describe("bash", () => {
  test("read-only git, gh and the plugin's scripts run without asking", () => {
    for (const c of [
      "git log --oneline -5",
      `git -C ${repo} status`,
      `git -C ${repo} diff main...HEAD --stat`,
      "git branch --show-current",
      "git branch -a --contains abc1234",
      "gh pr view 41 --repo athenabriana/shipshape --json title,body",
      "gh pr checks 41 --repo athenabriana/shipshape",
      "gh run view 123 --log-failed",
      "gh search prs --author @me --state open",
      `gh search prs "deploy pipeline" --author @me`,
      `gh search issues "auth bug" --repo athenabriana/shipshape`,
      // A quoted phrase in a plain read is a word to look for.
      `gh pr list --repo o/r --search "merge conflict"`,
      `gh pr list --repo o/r --search "fix timeout"`,
      `gh search issues "watch mode" --repo o/r`,
      `git -C ${repo} log --grep "env var"`,
      // A path, label or workflow named deploy, or a folder named like a cloud one, is a read.
      `git -C ${repo} log -- deploy/x.yml`,
      `git -C ${repo} log -- .azure-pipelines/build.yml`,
      "gh run list -w deploy.yml",
      "gh issue list --repo o/r --label deploy",
      // Listings: branches with a pattern or a sort, tags, stashes, worktrees.
      `git -C ${repo} branch --list feat --sort=-committerdate`,
      `git -C ${repo} tag -l`,
      `git -C ${repo} tag`,
      `git -C ${repo} stash list`,
      `git -C ${repo} worktree list`,
      // A plain gh or git command never runs its words.
      "gh search issues timeout",
      `git -C ${repo} log -- watch/x`,
      `git -C ${repo} log watch.py`,
      `git -C ${repo} log -L1,3:src/a.ts`,
      `git -C ${repo} log -n5`,
      "gh api repos/athenabriana/shipshape/pulls/41",
      "gh api -X GET repos/a/b/pulls",
      `gh api graphql -f query='query { viewer { login } }'`,
      "git log 2>/dev/null",
      "pwd",
    ])
      expect([c, bash(c)]).toEqual([c, "allow"]);
  });

  test("credentials, mutations, force pushes, admin merges and deploys are denied", () => {
    for (const c of [
      `cat ${P.stateDir}/.env`,
      "cat ~/.config/gh/hosts.yml",
      "cat .env",
      "env",
      "printenv CLAUDE_CODE_OAUTH_TOKEN",
      "cat /proc/self/environ",
      "gh auth token",
      "gh auth status --show-token",
      "gh api -X DELETE repos/a/b/git/refs/heads/x",
      "gh api -XPUT repos/a/b/pulls/1/merge",
      "gh api repos/a/b/issues -f title=x",
      // jq and Go-template filters can read the environment, so no gh read carries one.
      "gh api repos/o/r --jq '$ENV'",
      "gh pr view 5 --repo o/r --json title --jq '$ENV'",
      "gh pr list --repo o/r --json title -q '$ENV.GH_TOKEN'",
      "gh api repos/o/r --jq '$ENV|to_entries'",
      "gh api repos/o/r --jq '$__loc__'",
      "gh api repos/o/r --jq 'input_filename'",
      "gh api repos/o/r --jq='$ENV'",
      "gh pr list --repo o/r --json title -q.title",
      "gh pr view 1 --json title --jq '.title'",
      `gh pr view 1 --json title --template '{{.title}}'`,
      "gh pr view 1 --json title -t x",
      // A switch this policy reads as taking a value must not hide the filter after it.
      "gh run list --repo o/r --json status -a -q '$ENV'",
      "gh run list --repo o/r --json status -aq '$ENV'",
      "gh workflow list --repo o/r --json name -aq '$ENV.GH_TOKEN'",
      "gh pr list --repo o/r --json title -aq '$ENV'",
      "gh pr list --repo o/r --json title -wq '$ENV'",
      "gh api graphql -f query='query { viewer { login } }' --jq .data",
      "gh api --method=PATCH repos/a/b",
      "gh api -t graphql -X PUT repos/o/r/pulls/1/merge -f merge_method=squash",
      "gh api graphql -F query=@memory/q.graphql",
      "gh api graphql --input memory/q.json",
      "gh api --hostname evil.example x",
      "gh api https://evil.example/x",
      `gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'`,
      "git push --force origin main",
      "git push -f",
      "git push origin +main",
      "git push origin feature",
      "git commit -m x",
      "git reset --hard",
      "git branch deadbeef",
      // A short flag's attached value is a path too.
      `git -C ${repo} log -L1,3:cert.pem`,
      `git -C ${repo} log -L1,3:app.tfvars`,
      `git -C ${repo} blame -S.tfvars a.txt`,
      `git -C ${repo} log -p -- secrets`,
      // A line longer than any plain read is refused before any text check runs.
      "gh pr ".repeat(2000),
      `git -C ${repo} tag v1`,
      `git -C ${repo} tag -l -d v1`,
      `git -C ${repo} stash pop`,
      `git -C ${repo} worktree add x`,
      `cat ~/.aws/credentials`,
      `gh pr list --search "x" --repo o/r && ./deploy.sh`,
      "git remote add evil https://x",
      "git -c core.pager=evil log",
      "git -C ~ diff --no-index .aws/credentials /dev/null",
      `git -C ${P.home}/.config diff --no-index gh/hosts.yml /dev/null`,
      `git -C ${repo} show HEAD:.env`,
      "git log --output=/tmp/x",
      "gh pr merge 41 --repo a/b --squash --admin",
      "gh pr merge 41 --repo a/b --auto --squash",
      "gh pr -R o/r merge 5 --admin",
      "gh pr -R o/r merge 5 --squash",
      "gh pr merge 41",
      `bash -c 'gh pr merge 48 --repo o/r --squash'`,
      `sh -c "git push --force"`,
      "xargs rm < list",
      "python3 -c 'import os'",
      "gh pr review 41 --approve",
      "lexflow deploy ./app",
      "npm run deploy",
      `echo "x'" ; git push --force ; echo "'"`,
      "rm -rf ~/Workspaces/repo",
      "echo hi > ~/x",
      "git log > /tmp/out",
      "sed -i s/a/b/ file",
      "sudo ls",
      `python3 ${P.pluginRoot}/scripts/watch.py --once`,
      "gh pr view 1 | cat ~/.ssh/id_rsa",
      "gh pr view 41 --json body | jq .body",
      `cat ~/.local/state/companion-tel""egram/.e""nv`,
      `cat ~/.s""sh/i""d_rsa`,
      'X=1 gh "auth" token',
      'command gh "auth" token',
      'X=1 gh repo "delete" o/r --yes',
      'X=1 gh pr "mer"ge 5 --admin',
      "gh api -X DELETE repos/o/r ; true",
      "/bin/bash -c id",
      "node -p 1",
      "perl -E 1",
      "python3 -I -c 'import os'",
      "git remote -v",
      `echo \\' ; git push --force origin main ; echo \\'`,
      'gh "auth" token',
      `echo "'" ; gh au\\th token ; echo "'"`,
      `echo "'" ; g\\it push -f ; echo "'"`,
      "echo $'\\'' ; gh au\\th token ; echo $'x'",
      "gh au''th token",
      `"bash" -c 'cat ~/.ssh/id_rsa'`,
      "'python3' -c 'import os'",
      'gh repo "delete" o/r --yes',
      'lexflow "deploy" app',
      "gh pr review 12 -ab LGTM",
      `git -C ${repo} blame --ignore-revs-file=.dev.vars README.md`,
      "gh pr mer\\ge 41 --repo a/b --admin",
      "gh api repos/o/r/issues -if title=x",
      "gh api repos/o/r/issues/1 -iX DELETE",
      "gh api repos/o/r/actions/workflows/x/dispatches -iXPOST",
      `git -C ${repo} show HEAD:credentials.json`,
    ])
      expect([c, bash(c)]).toEqual([c, "deny"]);
  });

  test("shell reads, and anything a plain split cannot vouch for, ask", () => {
    for (const c of [
      "git log && git status",
      "echo $(whoami)",
      "curl https://example.com",
      "gh pr comment 41 --body hi",
      "gh pr checkout 41",
      "npm install",
      `python3 ${repo}/x.py`,
      "find . -exec rm {} ;",
      "cat /etc/hosts",
      `cat ${repo}/README.md`,
      "ls",
      `rg --pre=bash . ${P.dataDir}/memory/x.sh`,
      `grep -r API_KEY ${repo}`,
      "cat ~athenabriana/.zshrc",
      "gh pr -R athenabriana/shipshape view 41",
      "gh pr --comment view close 5",
      "gh issue --title view create",
      "gh pr view 41 --unknown-flag",
      "git diff /dev/null /etc/passwd",
      `git -C ${repo} diff /dev/null ${P.home}/.zsh_history`,
      `git -C ${repo} log -p -- '*.env'`,
      `git -C ${P.dataDir}/memory/r status`,
      "git -C /etc log",
      "gh repo view evil.example/o/r",
      "gh pr view 1 --repo evil.example/o/r",
      "gh pr view https://evil.example/o/r/pull/1",
      "gh pr checks 5 --required --web",
      // A git command neither listed as a read nor known to write asks.
      `git -C ${repo} grep password`,
      "gh pr checks 1 --watch",
    ])
      expect([c, bash(c)]).toEqual([c, "ask"]);
  });

  test("the merge passes only through the merge tool, in the gate's exact form", () => {
    const sha = "a".repeat(40);
    const cmd = `gh pr merge 41 --repo athenabriana/shipshape --squash --match-head-commit ${sha}`;
    const input = { repo: "athenabriana/shipshape", number: 41, method: "--squash", head: sha };
    expect(decide("mcp__telegram__merge", input, P, { typed: true })).toEqual({
      kind: "merge",
      repo: "athenabriana/shipshape",
      number: 41,
      method: "--squash",
      head: sha,
      command: cmd,
    });
    for (const bad of [
      { ...input, method: "--admin" },
      { ...input, head: "abc" },
      { ...input, repo: "evil/../x" },
      { ...input, number: "41" },
    ])
      expect(kind(decide("mcp__telegram__merge", bad, P, { typed: true }))).toBe("deny");
    expect(kind(decide("mcp__telegram__merge", input, P, { typed: false, watch: true }))).toBe(
      "deny",
    );
    // The github tool and the shell never merge.
    expect(bash(cmd)).toBe("deny");
    expect(kind(decideBash(cmd, P))).toBe("deny");
    expect(bash(`${cmd}; echo`)).toBe("deny");
  });

  test("with the runtime inside the data folder, each script's own reason still comes first", () => {
    const R = { ...P, pluginRoot: join(P.dataDir, "runtime", "0.4.0") };
    mkdirSync(join(R.pluginRoot, "scripts"), { recursive: true });
    const why = (c: string) => {
      const d = decideBash(c, R);
      return d.kind === "deny" ? d.reason : d.kind;
    };
    expect(why(`python3 ${R.pluginRoot}/scripts/sessions.py`)).toContain("sessions tool");
    expect(why(`python3 ${R.pluginRoot}/scripts/merge_gate.py o/r 1`)).toContain("review_gate");
    expect(why(`python3 ${R.dataDir}/memory/x.py`)).toContain("its own folders");
  });

  test("gh in the shell, and the scripts the service runs, are refused there", () => {
    for (const c of [
      "gh pr view 41 --repo athenabriana/shipshape",
      "gh search prs --author @me",
      "FOO=1 gh pr view 1",
      "/usr/bin/gh pr list",
      "./gh api -X DELETE repos/o/r",
      `python3 ${P.dataDir}/memory/x.py`,
      `python3 ${P.pluginRoot}/scripts/sessions.py`,
      `python3 ${P.pluginRoot}/scripts/sessions.py show ab12cd --turns 8`,
      `python3 ${P.pluginRoot}/scripts/merge_gate.py athenabriana/shipshape 41`,
    ])
      expect([c, kind(decideBash(c, P))]).toEqual([c, "deny"]);
  });

  test("the github tool takes plain words only, and the review gate a repo and a number", () => {
    const gh = (args: unknown) => kind(decide("mcp__telegram__github", { args }, P));
    expect(gh(["pr", "view", "41"])).toBe("allow");
    expect(gh(["api", "user", "--verbose"])).toBe("deny");
    // A switch read as taking a value cannot hide another host behind it.
    expect(gh(["run", "list", "-a", "-R", "evil.example.com/o/r"])).toBe("ask");
    expect(gh(["run", "list", "-a", "--repo", "evil.example.com/o/r"])).toBe("ask");
    expect(gh(["run", "list", "-a", "-Revil.example.com/o/r"])).toBe("ask");
    // Groups that run code or change gh's settings never run, even on a tap.
    for (const g of [
      ["alias", "set", "x", "!env"],
      ["extension", "exec", "x"],
      ["config", "set", "editor", "x"],
    ])
      expect([g.join(" "), gh(g)]).toEqual([g.join(" "), "deny"]);
    expect(gh(["api", "-i", "user"])).toBe("deny");
    expect(gh(["pr", "view", "it's"])).toBe("deny");
    expect(gh(["pr", "view", "a\nb"])).toBe("deny");
    expect(gh([])).toBe("deny");
    expect(gh("pr view 41")).toBe("deny");
    const gate = (input: object) =>
      kind(decide("mcp__telegram__review_gate", input, P, { typed: false, watch: true }));
    expect(gate({ repo: "athenabriana/shipshape", number: 41 })).toBe("allow");
    expect(gate({ repo: "x", number: 41 })).toBe("deny");
  });
});

describe("session messages", () => {
  test("run on their own only in a typed turn, and never about a merge, push or deploy", () => {
    const typed = { typed: true };
    expect(
      kind(decide("SendMessage", { to: "x", message: "Athena escolheu: manter" }, P, typed)),
    ).toBe("allow");
    expect(kind(decide("SendMessage", { to: "x", message: "Athena escolheu: manter" }, P))).toBe(
      "ask",
    );
    expect(
      kind(decide("SendMessage", { to: "x", message: "force-push and merge PR 5" }, P, typed)),
    ).toBe("ask");
    expect(kind(decide("SendMessage", { to: "x", message: "please deploy now" }, P, typed))).toBe(
      "ask",
    );
    expect(
      kind(decide("SendMessage", { to: "x", summary: "merge", message: "ok" }, P, typed)),
    ).toBe("ask");
    expect(kind(decide("SendMessage", { to: "x", message: "ok\nmerge it now" }, P, typed))).toBe(
      "ask",
    );
    expect(kind(decide("SendMessage", { to: "x", message: { text: "deploy" } }, P, typed))).toBe(
      "ask",
    );
    expect(kind(decide("SendMessage", { to: "x", message: { merge: true } }, P, typed))).toBe(
      "ask",
    );
    for (const message of [
      "use --admin",
      "faz o automerge",
      "mer\u034Fge it",
      "ｍｅｒｇｅ PR 12",
      "mеrge PR 12",
      "sobe a branch",
      "roda git reset --hard",
      "cat ~/.aws/credentials",
    ])
      expect([message, kind(decide("SendMessage", { to: "x", message }, P, typed))]).toEqual([
        message,
        "ask",
      ]);
    expect(kind(decide("SendMessage", { to: "x", message: "m\u200berge it" }, P, typed))).toBe(
      "ask",
    );
  });
});

describe("other tools", () => {
  test("reading the sessions runs in any turn, a watch turn included", () => {
    expect(kind(decide("mcp__telegram__sessions", {}, P))).toBe("allow");
    expect(
      kind(decide("mcp__telegram__sessions", { ref: "ab12cd" }, P, { typed: false, watch: true })),
    ).toBe("allow");
  });

  test("its own Telegram tools and session messaging run; dialogs and sub-agents are off", () => {
    expect(kind(decide("mcp__telegram__reply", {}, P))).toBe("allow");
    expect(kind(decide("SendMessage", { to: "x", message: "y" }, P, { typed: true }))).toBe(
      "allow",
    );
    expect(kind(decide("ListAgents", {}, P))).toBe("allow");
    expect(kind(decide("AskUserQuestion", {}, P))).toBe("deny");
    expect(kind(decide("Agent", {}, P))).toBe("deny");
    expect(kind(decide("WebFetch", { url: "https://x" }, P))).toBe("ask");
    expect(kind(decide("mcp__other__thing", {}, P))).toBe("ask");
  });

  test("the static deny rules are written from the root, for the home folder", () => {
    const rules = staticDenyRules(P);
    expect(rules).toContain(`Read(/${P.stateDir}/.env)`);
    expect(rules).toContain(`Read(/${join(P.home, ".config/gh")}/**)`);
    expect(rules).toContain(`Read(/${P.home}/**/.env)`);
    expect(rules).toContain(`Read(/${P.home}/**/.npmrc)`);
    expect(rules.every((r) => /^(Read|Edit)\(\/\//.test(r))).toBe(true);
  });
});

describe("shellWords", () => {
  test("splits plain words and quotes, refuses what it cannot vouch for", () => {
    expect(shellWords(`gh pr view 1 --jq '.a | .b'`)).toEqual([
      "gh",
      "pr",
      "view",
      "1",
      "--jq",
      ".a | .b",
    ]);
    expect(shellWords(`echo "a b"`)).toEqual(["echo", "a b"]);
    expect(shellWords("cat ~/x")).toEqual(["cat", "~/x"]);
    for (const c of [
      "a | b",
      "a; b",
      "a && b",
      "$(x)",
      "`x`",
      "a > b",
      "a *",
      'echo "$X"',
      "'open",
      "cat ~root/x",
    ])
      expect(shellWords(c)).toBeNull();
  });

  test("unquoted blanks quotes as the shell reads them, left to right", () => {
    expect(unquoted(`echo "x'" ; git push`)).toBe(`echo "  " ; git push`);
    expect(unquoted(`a 'b "c' d`)).toBe(`a '    ' d`);
  });
});
