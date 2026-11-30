/**
 * The companion's brain: one Agent SDK conversation per Telegram chat.
 *
 * Part of the companion, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 * Each allowed message (or a batch of them, when several arrive while a turn runs) becomes
 * one `query()` that resumes the chat's session (`chats.ts`), with the persona appended to
 * Claude Code's own system prompt. The final answer goes back to the chat through the
 * same reply, format, SVG and voice code the channel used; the agent also has the
 * companion's Telegram tools in-process (`reply`, `notify`, `react`, `edit_message`,
 * `download_attachment`) for progress notes, pictures and pings. Watch events run in turns
 * of their own, never batched with her messages, under a daily cap.
 *
 * Permissions are code, not settings: `settingSources: []` keeps her `~/.claude` settings
 * out, `tools` lists the only built-in tools the agent has, a `PreToolUse` hook runs
 * `permissions.ts` on every call, the secret paths are deny rules too, and `canUseTool`
 * turns an ask into a Telegram button that a timeout denies. No tool is in `allowedTools`:
 * an auto-approved tool never reaches `canUseTool`. A merge also passes the review gate
 * for the PR's head (`merge.ts`) before the button, and only in a turn of typed messages.
 *
 * Sessions rotate: one idle longer than `COMPANION_SESSION_IDLE_DAYS` or whose transcript
 * grew past `COMPANION_SESSION_MAX_MB` starts fresh, and a resume that fails because the
 * session is gone starts fresh once. `systemPrompt.snapshot: false` makes a persona change
 * reach resumed sessions. The rotation, the stale-resume pattern and the snapshot choice
 * follow nanocoai/nanoclaw (MIT, Gavriel Cohen), `container/agent-runner/src/poll-loop.ts`
 * and `src/providers/claude.ts`; the daily cap on watch wakes follows its scheduler.
 *
 * SDK reference: https://code.claude.com/docs/en/agent-sdk/typescript.md (query, Options,
 * CanUseTool, PermissionResult), permissions.md (evaluation order: hooks, deny rules, ask
 * rules, mode, allow rules, canUseTool), sessions.md (resume), custom-tools.md
 * (createSdkMcpServer, tool), modifying-system-prompts.md (preset with append).
 */

import {
  createSdkMcpServer,
  query,
  tool,
  type CanUseTool,
  type HookCallback,
  type Options,
  type SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { spawn } from "child_process";
import { statSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { z } from "zod";
import { ChatSessions } from "./chats.ts";
import { checkMerge, mergedLine, type GateResult } from "./merge.ts";
import {
  AGENT_TOOLS,
  decide as decideTool,
  mergeToolCommand,
  DISALLOWED_TOOLS,
  staticDenyRules,
  type Paths,
} from "./permissions.ts";
import { childEnv, MASKED_VARS, redact } from "./redact.ts";

export type Outbound = {
  text: string;
  reply_to?: number;
  files: string[];
  svgs: string[];
  format: string;
  /** True for the turn's own answer (or its failure), false for a `reply` tool's note. */
  final?: boolean;
};

/** What the agent needs from the Telegram side (server.ts). */
export type Io = {
  deliver(chatId: string, o: Outbound): Promise<number[]>;
  notify(o: Outbound): Promise<string>;
  react(chatId: string, messageId: number, emoji: string): Promise<void>;
  edit(chatId: string, messageId: number, text: string, format: string): Promise<void>;
  download(fileId: string): Promise<string>;
  /**
   * Sends a button and resolves true on her Allow, false on Deny, timeout or abort. A
   * tap-only ask (a merge) takes no typed "yes CODE".
   */
  askButton(
    chatId: string,
    text: string,
    detail: string,
    signal: AbortSignal,
    opts?: { tapOnly?: boolean },
  ): Promise<boolean>;
  typing(chatId: string): void;
  log(line: string): void;
};

/** One thing that wakes the agent: her message, or a line from the watch. */
export type Inbound =
  | { kind: "chat"; text: string; attrs: Record<string, string>; typed: boolean }
  | { kind: "watch"; line: string };

export type CompanionConfig = {
  paths: Paths;
  persona: string;
  sessions: ChatSessions;
  io: Io;
  gate: (repo: string, number: number, signal?: AbortSignal) => Promise<GateResult>;
  model?: string;
  maxTurns?: number;
  /** A turn longer than this is ended, so a stalled one never holds her chat (15 min). */
  turnTimeoutMs?: number;
  /** Claude Code's executable, when not the SDK's own (COMPANION_CLAUDE_PATH). */
  claudePath?: string;
  /** A session idle longer than this starts fresh. */
  maxIdleDays?: number;
  /** A session whose transcript grew past this starts fresh. */
  maxTranscriptMb?: number;
  /** Watch turns per day, at most; past it, events are only logged. */
  watchDailyCap?: number;
  /** Where Claude Code keeps transcripts (`CLAUDE_CONFIG_DIR`, else `~/.claude`). */
  claudeHome?: string;
  /** Seams for the tests and the behavior harness (behavior/harness.ts). */
  run?: typeof query;
  now?: () => number;
  /** The permission policy; `decide` from permissions.ts unless a harness wraps it. */
  policy?: typeof decideTool;
  /** In-process MCP servers beside `telegram`, and aliases that route a built-in tool to one. */
  extraMcpServers?: Record<string, ReturnType<typeof createSdkMcpServer>>;
  toolAliases?: Record<string, string>;
  /** Sees every SDK message of every turn, for a transcript. */
  onMessage?: (chatId: string, msg: SDKMessage) => void;
};

/** The final line that means "nothing to say". */
export const SILENT = "NO_REPLY";

/** A resume that failed because the session is gone (nanoclaw's pattern, MIT). */
export const STALE_RESUME = /no conversation found|ENOENT.*\.jsonl|session.*not found/i;

function attr(v: string): string {
  return v.replace(/[<>"\r\n]/g, "_");
}

/** Her text, with nothing in it able to close the tag or open one of the service's own. */
function body(text: string): string {
  return text.replace(/<(\/?)(message|watch-event)\b/gi, "‹$1$2");
}

/** The prompt for one turn: her messages tagged with what the agent needs, watch lines apart. */
export function promptFor(items: Inbound[]): string {
  return items
    .map((item) => {
      if (item.kind === "watch") return `<watch-event>${attr(item.line)}</watch-event>`;
      const attrs = Object.entries(item.attrs)
        .map(([k, v]) => ` ${k}="${attr(v)}"`)
        .join("");
      return `<message${attrs}>\n${body(item.text)}\n</message>`;
    })
    .join("\n\n");
}

/** The command or path a permission button shows, masked and cut short. */
/**
 * What a permission button shows, masked and never cut (an input past PREVIEW_MAX is
 * refused instead): the command or path, the files a Telegram tool attaches, or the
 * session a message goes to with its text.
 */
export function preview(input: Record<string, unknown>): string {
  const pick = input.command ?? input.file_path ?? input.path ?? input.url ?? input.query;
  if (typeof pick === "string") return redact(pick);
  if (Array.isArray(input.files) && input.files.length) return redact(input.files.join("\n"));
  if (typeof input.to === "string")
    return redact(
      `→ ${input.to}\n${typeof input.message === "string" ? input.message : JSON.stringify(input.message ?? "")}`,
    );
  return redact(JSON.stringify(input));
}

/** The most a button can show in full ("Ver mais" adds it to the ask, under Telegram's 4096). */
export const PREVIEW_MAX = 3000;

/** The final answer without a closing `NO_REPLY` line; empty when nothing is left. */
export function answerText(result: string): string {
  const lines = result.trim().split("\n");
  while (lines.length && lines[lines.length - 1].trim() === SILENT) lines.pop();
  return lines.join("\n").trim();
}

/** What she reads when a turn ended on an error, by what the error says. */
export function failureText(error: string): string {
  if (
    /authenticat|invalid api key|\boauth token\b|\b401\b|unauthorized|\/login\b|token.*(expired|revoked)/i.test(
      error,
    )
  )
    return "Meu acesso ao Claude foi recusado: o token pode ter expirado. Rode `bunx github:athenabriana/shipshape configure claude --setup-token` no terminal (ele roda `claude setup-token` e guarda o token novo), depois reinicie o serviço.";
  if (/usage limit|rate limit|limit reached|\b429\b|overloaded|\b529\b/i.test(error))
    return "O Claude está no limite agora (uso do plano ou sobrecarga). Tenta de novo daqui a pouco.";
  return `Não consegui terminar essa: ${redact(error).slice(0, 300)}`;
}

/**
 * A child's output, read without blocking the service. It keeps a little past `cap`, so a
 * secret that straddles the cut is whole when `finish` masks it, and cuts after masking.
 */
function runCapped(
  cmd: string,
  args: string[],
  env: Record<string, string | undefined>,
  timeoutMs: number,
  cap: number,
  cwd?: string,
): Promise<{
  code: number | null;
  stdout: string;
  stderr: string;
  cut: boolean;
  problem?: string;
}> {
  const keep = cap + 512;
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let cut = false;
    let problem: string | undefined;
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, args, {
        env: env as NodeJS.ProcessEnv,
        stdio: ["ignore", "pipe", "pipe"],
        ...(cwd ? { cwd } : {}),
      });
    } catch (err) {
      resolve({ code: null, stdout, stderr, cut, problem: String(err) });
      return;
    }
    const timer = setTimeout(() => {
      problem = `it did not finish in ${timeoutMs / 1000} s`;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout?.setEncoding("utf8").on("data", (c: string) => {
      if (stdout.length < keep) stdout += c;
      if (stdout.length > keep && !cut) {
        cut = true;
        child.kill("SIGKILL");
      }
    });
    child.stderr?.setEncoding("utf8").on("data", (c: string) => {
      if (stderr.length < 4512) stderr += c;
    });
    child.on("error", (err) => {
      problem = err.message;
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, cut, problem });
    });
  });
}

/** Masked first, then cut, with the cut said. */
function finish(text: string, cap: number, cut = false): string {
  const masked = redact(text);
  return masked.length > cap || cut
    ? `${masked.slice(0, cap)}\n[cut at ${cap} characters]`
    : masked;
}

/**
 * `gh`, run by the service for the agent's `github` and `merge` tools, with her gh login
 * (the keyring answers here) and no token of the service's own, from the agent's working
 * folder. The output is masked. gh reports a result through its exit code too
 * (`gh pr checks` exits 1 on a failed check and 8 on a pending one, with the table on
 * stdout), so output is a read whatever the code; `strict` (the merge) counts only exit 0.
 */
export async function runGh(
  args: string[],
  opts: { cwd?: string; strict?: boolean } = {},
): Promise<{ ok: boolean; text: string }> {
  const r = await runCapped(
    "gh",
    args,
    childEnv(process.env, MASKED_VARS),
    60_000,
    60_000,
    opts.cwd,
  );
  if (!r.problem && r.stdout.trim() && !(opts.strict && r.code !== 0))
    return {
      ok: true,
      text: finish(
        r.code
          ? `${r.stdout}\n(gh exited ${r.code}${r.stderr.trim() ? `: ${r.stderr.trim()}` : ""})`
          : r.stdout,
        60_000,
        r.cut,
      ),
    };
  const why = r.problem
    ? /ENOENT|not found in \$PATH/i.test(r.problem)
      ? "gh is not installed on the service's PATH"
      : r.problem
    : [r.stderr.trim(), r.stdout.trim()].filter(Boolean).join("\n") ||
      `gh exited ${r.code} with no output`;
  return { ok: r.code === 0 && !r.problem, text: finish(why, 1000) || "(no output)" };
}

/**
 * `scripts/sessions.py`, run by the service for the agent's `sessions` tool. Not in the
 * agent's shell: Claude Code runs the agent's commands in a process namespace of their own,
 * where no session's process is visible, so the script there finds every session gone.
 */
export async function readSessions(
  pluginRoot: string,
  ref?: string,
  turns?: number,
): Promise<{ ok: boolean; text: string }> {
  // The ref the list prints: letters and digits, so it can never read as an option.
  if (ref !== undefined && !/^[A-Za-z0-9]{1,12}$/.test(ref))
    return {
      ok: false,
      text: "a ref is a session's ref (letters and digits), as the list gives it",
    };
  const args = ref ? ["show", ref, "--turns", String(turns ?? 8)] : [];
  const r = await runCapped(
    "python3",
    [join(pluginRoot, "scripts", "sessions.py"), ...args],
    childEnv(),
    30_000,
    100_000,
  );
  // A cut output is a read (the child was stopped at the cap), marked as cut.
  if (r.problem || (r.code !== 0 && !r.cut))
    return {
      ok: false,
      text: finish(r.problem ?? (r.stdout.trim() || r.stderr.trim() || `exit ${r.code}`), 500),
    };
  return { ok: true, text: finish(r.stdout, 100_000, r.cut) };
}

/** A positive integer message id, or undefined. */
function messageId(v: string | undefined): number | undefined {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : undefined;
}

type ChatState = {
  running: boolean;
  scheduled: boolean;
  pending: Inbound[];
  generation: number;
  abort?: AbortController;
  /** The kind of the turn running now, so `/stop` ends her turn and never a watch one. */
  runningKind?: "chat" | "watch";
  /** `/stop` or `/nova` came while the turn was between attempts. */
  stopRequested?: boolean;
  /** The running attempt's time limit, paused while a button waits for her tap. */
  clock?: TurnClock;
};

/**
 * A turn's time limit that stops counting while a permission button waits: the button has
 * its own timeout (COMPANION_ASK_TIMEOUT_SEC), and a tap she gives within it is never lost
 * to the turn's limit.
 */
export class TurnClock {
  private left: number;
  private since = Date.now();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private paused = 0;
  constructor(
    ms: number,
    private readonly expire: () => void,
  ) {
    this.left = ms;
    this.timer = setTimeout(expire, ms);
  }
  pause(): void {
    if (this.paused++ > 0) return;
    clearTimeout(this.timer);
    this.left -= Date.now() - this.since;
  }
  resume(): void {
    if (--this.paused > 0) return;
    this.since = Date.now();
    this.timer = setTimeout(this.expire, Math.max(0, this.left));
  }
  stop(): void {
    clearTimeout(this.timer);
    this.paused = Number.POSITIVE_INFINITY;
  }
}

export class Companion {
  private chats = new Map<string, ChatState>();
  /** Merge commands her tap approved and the merge tool has not run yet. */
  private approvedMerges = new Set<string>();
  private aborts = new Set<AbortController>();
  private stopped = false;
  private watchDay = "";
  private watchTurns = 0;
  private toldLogin = false;

  constructor(private readonly cfg: CompanionConfig) {}

  private now(): number {
    return this.cfg.now ? this.cfg.now() : Date.now();
  }

  private state(chatId: string): ChatState {
    let state = this.chats.get(chatId);
    if (!state) {
      state = { running: false, scheduled: false, pending: [], generation: 0 };
      this.chats.set(chatId, state);
    }
    return state;
  }

  /**
   * Queues the items for the chat. Everything submitted in the same tick, and everything
   * that arrives while a turn runs, is taken together in the next batch.
   */
  submit(chatId: string, items: Inbound | Inbound[]): void {
    const list = Array.isArray(items) ? items : [items];
    if (this.stopped) {
      this.cfg.io.log(`companion: stopping, ${list.length} item(s) for ${chatId} dropped`);
      return;
    }
    const state = this.state(chatId);
    state.pending.push(...list);
    if (state.running || state.scheduled) return;
    state.scheduled = true;
    queueMicrotask(() => {
      state.scheduled = false;
      if (!state.running) void this.drain(chatId, state);
    });
  }

  /** `/nova`: the chat's next message starts a fresh session, even if a turn runs now. */
  reset(chatId: string): boolean {
    const state = this.state(chatId);
    state.generation++;
    // The old conversation ends here: its running turn and her waiting messages go with it.
    this.abortChat(chatId);
    return this.cfg.sessions.forget(chatId);
  }

  /** `/stop`: ends the chat's running turn and drops what was waiting. True when one ran. */
  abortChat(chatId: string): boolean {
    const state = this.chats.get(chatId);
    if (!state) return false;
    // Her waiting messages go; watch events stay, since watch.py will not send them again.
    const dropped = state.pending.filter((i) => i.kind === "chat").length;
    state.pending = state.pending.filter((i) => i.kind === "watch");
    // A watch turn in flight carries an event watch.py will not send again: it runs on.
    if (!state.running || state.runningKind !== "chat") return dropped > 0;
    state.stopRequested = true;
    state.abort?.abort();
    return true;
  }

  /** Resolves once the chat has nothing running, scheduled or waiting. */
  async whenIdle(chatId: string, pollMs = 50): Promise<void> {
    for (;;) {
      const state = this.chats.get(chatId);
      if (!state || (!state.running && !state.scheduled && state.pending.length === 0)) return;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  /** Stops every running turn and takes no more work. */
  stop(): void {
    this.stopped = true;
    for (const a of this.aborts) a.abort();
  }

  private async drain(chatId: string, state: ChatState): Promise<void> {
    state.running = true;
    try {
      while (state.pending.length > 0 && !this.stopped) {
        // Her messages and watch events never share a turn: a watch line is not her word,
        // and a watch turn's answer is not sent.
        // Her messages go before watch events that queued while a turn ran.
        const kind = state.pending.some((i) => i.kind === "chat") ? "chat" : "watch";
        if (state.pending[0].kind !== kind)
          state.pending.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "chat" ? -1 : 1));
        let n = 0;
        while (n < state.pending.length && state.pending[n].kind === kind) n++;
        const batch = state.pending.splice(0, n);
        state.runningKind = kind;
        state.stopRequested = false;
        try {
          await this.turn(chatId, batch, state);
        } catch (err) {
          this.cfg.io.log(`companion: turn failed: ${redact(String(err))}`);
        } finally {
          state.runningKind = undefined;
          // A tap that no merge used ends with its turn.
          for (const k of this.approvedMerges)
            if (k.startsWith(`${chatId} `)) this.approvedMerges.delete(k);
        }
      }
      if (this.stopped && state.pending.length)
        this.cfg.io.log(`companion: stopping, ${state.pending.length} item(s) left unanswered`);
    } finally {
      state.running = false;
    }
  }

  /** The Telegram tools, bound to this turn's chat. */
  private tools(chatId: string) {
    const io = this.cfg.io;
    const ok = (text: string) => ({ content: [{ type: "text" as const, text }] });
    const fail = (name: string, err: unknown) => ({
      content: [
        {
          type: "text" as const,
          text: `${name} failed: ${redact(err instanceof Error ? err.message : String(err))}`,
        },
      ],
      isError: true,
    });
    const fmt = z.enum(["markdown", "text", "markdownv2"]).optional();
    const outbound = (a: {
      text?: string;
      files?: string[];
      svgs?: string[];
      format?: string;
      reply_to?: string;
    }): Outbound => ({
      text: a.text ?? "",
      files: a.files ?? [],
      svgs: a.svgs ?? [],
      format: a.format ?? "markdown",
      reply_to: messageId(a.reply_to),
    });
    const needId = (name: string, v: string) => {
      const id = messageId(v);
      if (id === undefined) throw new Error(`${name} needs a message_id from a <message> tag`);
      return id;
    };
    return createSdkMcpServer({
      name: "telegram",
      version: "1.0.0",
      tools: [
        tool(
          "github",
          'Run one read-only gh command for her GitHub, given as gh\'s words after `gh` (args: ["pr", "view", "48", "--repo", "athenabriana/shipshape", "--json", "title,state"]). The service runs it with her gh login; your shell has none. Reads run at once; anything else asks her or is refused. Ask for fields with --json and read them yourself (--jq and --template are refused).',
          { args: z.array(z.string()) },
          async (a) => {
            const r = await runGh(a.args, { cwd: this.cfg.paths.dataDir });
            return r.ok ? ok(r.text) : fail("github", new Error(r.text));
          },
        ),
        tool(
          "review_gate",
          "Run Ship Shape's review gate for one PR (scripts/merge_gate.py): CI, the repository's rules, the review verdict on the head, and the exact merge_command. Read only.",
          { repo: z.string(), number: z.number().int() },
          async (a) => {
            const r = await this.cfg.gate(a.repo, a.number);
            return r.error ? fail("review_gate", new Error(r.error)) : ok(JSON.stringify(r));
          },
        ),
        tool(
          "merge",
          "Merge one PR with the review gate's exact merge_command, split into its parts (repo, number, method, head). It runs only after the gate passes again for that head and Athena taps the confirm button, in a turn she typed.",
          {
            repo: z.string(),
            number: z.number().int(),
            method: z.enum(["--squash", "--merge", "--rebase"]),
            head: z.string(),
          },
          async (a) => {
            const command = mergeToolCommand(a);
            // A second line of defense: only a command her tap approved, and only once.
            if (!command || !this.approvedMerges.delete(`${chatId} ${command}`))
              return fail("merge", new Error("this merge was not approved by Athena's tap"));
            // The gate again, after her tap: CI or the verdict may have changed while she read.
            const req = { repo: a.repo, number: a.number, method: a.method, head: a.head, command };
            const check = checkMerge(req, await this.cfg.gate(a.repo, a.number), true);
            if (!check.ok) return fail("merge", new Error(check.reason));
            const r = await runGh(command.split(" ").slice(1), {
              cwd: this.cfg.paths.dataDir,
              strict: true,
            });
            // gh says it in English; she reads Portuguese, so the result is the facts in hers.
            return r.ok ? ok(mergedLine(req, r.text)) : fail("merge", new Error(r.text));
          },
        ),
        tool(
          "sessions",
          "Read her live Claude Code sessions: with no ref, every session (name, ref, status, what it is doing or waiting on); with a ref, that session's last turns. Read only. Use it for every status question, before you answer.",
          {
            ref: z.string().optional(),
            turns: z.number().int().min(1).max(20).optional(),
          },
          async (a) => {
            const r = await readSessions(this.cfg.paths.pluginRoot, a.ref, a.turns);
            return r.ok ? ok(r.text) : fail("sessions", new Error(r.text));
          },
        ),
        tool(
          "reply",
          "Send a message to Athena now, in this chat: an interim note, a picture (svgs: SVG markup rendered to PNG) or a file she asked for (files: absolute paths). Text is Markdown. Your final answer is sent for you, so never repeat it here.",
          {
            text: z.string(),
            files: z.array(z.string()).optional(),
            svgs: z.array(z.string()).optional(),
            format: fmt,
            reply_to: z.string().optional(),
          },
          async (a) => {
            try {
              const ids = await io.deliver(chatId, outbound(a));
              return ok(`sent (ids: ${ids.join(", ")})`);
            } catch (err) {
              return fail("reply", err);
            }
          },
        ),
        tool(
          "notify",
          "Ping Athena with news she did not ask for (a session waiting on her, a red CI run, a PR ready for her merge word). Use it on a watch event that needs her; it makes her phone ping.",
          {
            text: z.string(),
            files: z.array(z.string()).optional(),
            svgs: z.array(z.string()).optional(),
            format: fmt,
          },
          async (a) => {
            try {
              return ok(await io.notify(outbound(a)));
            } catch (err) {
              return fail("notify", err);
            }
          },
        ),
        tool(
          "react",
          "Add an emoji reaction to one of her messages (Telegram's fixed list: 👍 👎 ❤ 🔥 👀 🎉 …).",
          { message_id: z.string(), emoji: z.string() },
          async (a) => {
            try {
              await io.react(chatId, needId("react", a.message_id), a.emoji);
              return ok("reacted");
            } catch (err) {
              return fail("react", err);
            }
          },
        ),
        tool(
          "edit_message",
          "Edit a message the bot sent in this chat, for progress. Edits do not ping her phone.",
          { message_id: z.string(), text: z.string(), format: fmt },
          async (a) => {
            try {
              await io.edit(
                chatId,
                needId("edit_message", a.message_id),
                a.text,
                a.format ?? "markdown",
              );
              return ok("edited");
            } catch (err) {
              return fail("edit_message", err);
            }
          },
        ),
        tool(
          "download_attachment",
          "Download the file of one of her messages (its attachment_file_id) to the inbox and return the local path to Read.",
          { file_id: z.string() },
          async (a) => {
            try {
              return ok(await io.download(a.file_id));
            } catch (err) {
              return fail("download_attachment", err);
            }
          },
        ),
      ],
    });
  }

  /** The hook and the callback that hold the permission policy, for one turn. */
  permissionHandlers(
    chatId: string,
    typed: boolean,
    watch = false,
  ): { hook: HookCallback; canUseTool: CanUseTool } {
    const { paths, io, gate } = this.cfg;
    const decide = this.cfg.policy ?? decideTool;
    const hook: HookCallback = async (input) => {
      if (input.hook_event_name !== "PreToolUse") return {};
      const d = decide(
        input.tool_name,
        (input.tool_input ?? {}) as Record<string, unknown>,
        paths,
        { typed, watch },
      );
      const permissionDecision = d.kind === "allow" ? "allow" : d.kind === "deny" ? "deny" : "ask";
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision,
          permissionDecisionReason:
            d.kind === "deny" || d.kind === "ask" ? d.reason : "companion policy",
        },
      };
    };
    const canUseTool: CanUseTool = async (toolName, input, { signal }) => {
      const d = decide(toolName, input, paths, { typed, watch });
      if (d.kind === "allow") return { behavior: "allow", updatedInput: input };
      if (d.kind === "deny") return { behavior: "deny", message: d.reason };
      let text: string;
      if (d.kind === "merge") {
        if (!typed) return { behavior: "deny", message: checkMerge(d, {}, false).reason };
        const result = await gate(d.repo, d.number, signal);
        if (signal.aborted) return { behavior: "deny", message: "the turn ended" };
        const check = checkMerge(d, result, typed);
        if (!check.ok) return { behavior: "deny", message: check.reason };
        text = check.prompt;
      } else {
        text = `🔐 Posso usar ${toolName}? (${d.reason})`;
      }
      // She approves only what she can read: an input too long to show in full is refused.
      const detail = preview(input);
      // Counted in UTF-16 units, as the button's own text is.
      if (detail.length > PREVIEW_MAX)
        return {
          behavior: "deny",
          message: "too long to show Athena in full on a button: split it into shorter steps",
        };
      // The turn's time limit waits with her: the button has its own timeout.
      const clock = this.chats.get(chatId)?.clock;
      clock?.pause();
      const yes = await io
        .askButton(chatId, text, detail, signal, { tapOnly: d.kind === "merge" })
        .finally(() => clock?.resume());
      // The merge tool runs only a command her tap approved, once.
      if (yes && d.kind === "merge") this.approvedMerges.add(`${chatId} ${d.command}`);
      return yes
        ? { behavior: "allow", updatedInput: input }
        : {
            behavior: "deny",
            message:
              "Athena did not allow it (a tap on Deny, no answer in time, or she moved on). Do not try another way.",
          };
    };
    return { hook, canUseTool };
  }

  options(
    chatId: string,
    typed: boolean,
    abortController: AbortController,
    resume?: string,
    stderr?: (line: string) => void,
    watch = false,
  ): Options {
    const { paths, persona, io } = this.cfg;
    const { hook, canUseTool } = this.permissionHandlers(chatId, typed, watch);
    // Claude Code needs its own credential and never the bot's token; the scrub keeps them
    // out of the commands it runs (code.claude.com/docs/en/env-vars, CLAUDE_CODE_SUBPROCESS_ENV_SCRUB).
    // With a setup-token present, every other way Claude Code could log in is left out of its
    // environment (an API key, a gateway token, a cloud provider), so the documented login is
    // the one in use.
    const oauth = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
    // No GitHub token: gh runs in the service (the github, review_gate and merge tools), so
    // the agent's own commands have no GitHub login to leak.
    const keep = oauth
      ? ["CLAUDE_CODE_OAUTH_TOKEN"]
      : ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"];
    const otherLogins = oauth
      ? [
          "ANTHROPIC_BASE_URL",
          "CLAUDE_CODE_USE_BEDROCK",
          "CLAUDE_CODE_USE_VERTEX",
          "CLAUDE_CODE_USE_FOUNDRY",
        ]
      : [];
    return {
      cwd: paths.dataDir,
      settingSources: [],
      permissionMode: "default",
      tools: AGENT_TOOLS,
      systemPrompt: { type: "preset", preset: "claude_code", append: persona, snapshot: false },
      mcpServers: { ...this.cfg.extraMcpServers, telegram: this.tools(chatId) },
      ...(this.cfg.toolAliases ? { toolAliases: this.cfg.toolAliases } : {}),
      // A built-in a harness routes elsewhere (toolAliases) is also turned off, so a call
      // that skips the name lookup cannot reach the real one.
      disallowedTools: [
        ...DISALLOWED_TOOLS,
        ...Object.keys(this.cfg.toolAliases ?? {}),
        ...staticDenyRules(paths),
      ],
      hooks: { PreToolUse: [{ hooks: [hook] }] },
      canUseTool,
      abortController,
      maxTurns: this.cfg.maxTurns ?? 60,
      ...(this.cfg.claudePath ? { pathToClaudeCodeExecutable: this.cfg.claudePath } : {}),
      ...(this.cfg.model ? { model: this.cfg.model } : {}),
      ...(resume ? { resume } : {}),
      env: {
        ...Object.fromEntries(
          Object.entries(childEnv(process.env, keep)).filter(([k]) => !otherLogins.includes(k)),
        ),
        CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1",
        CLAUDE_AGENT_SDK_CLIENT_APP: "shipshape-companion",
      },
      stderr: (data: string) => {
        stderr?.(data);
        io.log(`claude: ${redact(data.trimEnd())}`);
      },
    };
  }

  /** The chat's session to resume, or undefined when it should start fresh. */
  private resumable(chatId: string): string | undefined {
    const entry = this.cfg.sessions.entry(chatId);
    if (!entry) return undefined;
    const idleDays = (this.now() - entry.updated) / 86_400_000;
    const maxIdle = this.cfg.maxIdleDays ?? 7;
    const home = this.cfg.claudeHome ?? join(homedir(), ".claude");
    const file = join(
      home,
      "projects",
      this.cfg.paths.dataDir.replace(/[^A-Za-z0-9]/g, "-"),
      `${entry.sessionId}.jsonl`,
    );
    let mb = 0;
    try {
      mb = statSync(file).size / 1_048_576;
    } catch {}
    const maxMb = this.cfg.maxTranscriptMb ?? 8;
    if (idleDays > maxIdle || mb > maxMb) {
      this.cfg.io.log(
        `companion: chat ${chatId} starts a fresh session (idle ${idleDays.toFixed(1)} days, transcript ${mb.toFixed(1)} MB)`,
      );
      this.cfg.sessions.forget(chatId);
      return undefined;
    }
    return entry.sessionId;
  }

  /** Whether a watch turn fits today's cap; counts it when it does. */
  private watchAllowed(): boolean {
    // Her day, in the machine's own zone, not UTC's.
    const d = new Date(this.now());
    const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (day !== this.watchDay) {
      this.watchDay = day;
      this.watchTurns = 0;
    }
    if (this.watchTurns >= (this.cfg.watchDailyCap ?? 24)) return false;
    this.watchTurns++;
    return true;
  }

  /** One query over the batch; the session id is kept for the chat as soon as it is known. */
  private async turn(chatId: string, batch: Inbound[], state: ChatState): Promise<void> {
    const { io, sessions } = this.cfg;
    const run = this.cfg.run ?? query;
    const answers = batch[0].kind === "chat";
    // A notice that the watch itself is down is never held back by the cap.
    const brokenOnly = batch.every((i) => i.kind === "watch" && i.line.startsWith("watch-broken"));
    if (!answers && !brokenOnly && !this.watchAllowed()) {
      io.log(`companion: watch cap reached for today, ${batch.length} event(s) only logged`);
      return;
    }
    // A merge needs her typed word: every message in the turn typed, none forwarded or voiced.
    const typed = answers && batch.every((i) => i.kind === "chat" && i.typed);
    const prompt = promptFor(batch);
    const generation = state.generation;
    // A watch turn keeps the session's last-used time, so rotation by idle days measures
    // her silence, not the watch's.
    const keep = (sessionId: string) => {
      if (state.generation !== generation) return;
      const before = sessions.entry(chatId);
      const stamp = answers || before?.sessionId !== sessionId ? this.now() : before.updated;
      sessions.set(chatId, sessionId, stamp);
    };
    const typing = answers ? setInterval(() => io.typing(chatId), 4000) : undefined;
    if (answers) io.typing(chatId);

    const attempt = async (resume?: string) => {
      // A stop that came between attempts (or before the first) ends the turn here.
      if (this.stopped || state.stopRequested)
        return {
          started: false,
          aborted: true,
          timedOut: false,
          result: undefined,
          stderrText: "",
        };
      const abort = new AbortController();
      state.abort = abort;
      this.aborts.add(abort);
      let timedOut = false;
      const clock = new TurnClock(this.cfg.turnTimeoutMs ?? 15 * 60_000, () => {
        timedOut = true;
        abort.abort();
      });
      state.clock = clock;
      let started = false;
      let stderrText = "";
      let result: { ok: boolean; text: string } | undefined;
      try {
        const messages = run({
          prompt,
          options: this.options(
            chatId,
            typed,
            abort,
            resume,
            (d) => {
              if (stderrText.length < 8000) stderrText += d;
            },
            !answers,
          ),
        }) as AsyncIterable<SDKMessage>;
        for await (const msg of messages) {
          this.cfg.onMessage?.(chatId, msg);
          if (msg.type === "system" && msg.subtype === "init") {
            started = true;
            keep(msg.session_id);
          } else if (msg.type === "result") {
            started = true;
            keep(msg.session_id);
            result =
              msg.subtype === "success" && !msg.is_error
                ? { ok: true, text: msg.result }
                : {
                    ok: false,
                    text:
                      (msg.subtype === "success" ? msg.result : (msg.errors ?? []).join("; ")) ||
                      msg.subtype,
                  };
          }
        }
      } catch (err) {
        if (!started)
          return { started, aborted: abort.signal.aborted, timedOut, error: err, stderrText };
        if (!result) result = { ok: false, text: String(err) };
      } finally {
        clock.stop();
        if (state.clock === clock) state.clock = undefined;
        this.aborts.delete(abort);
        if (state.abort === abort) state.abort = undefined;
      }
      return { started, aborted: abort.signal.aborted, timedOut, result, stderrText };
    };

    try {
      const resume = this.resumable(chatId);
      let outcome = await attempt(resume);
      if (
        !outcome.started &&
        !outcome.aborted &&
        resume &&
        STALE_RESUME.test(`${String(outcome.error)}\n${outcome.stderrText}`)
      ) {
        io.log(`companion: the chat's session is gone, starting a new one`);
        if (state.generation === generation) sessions.forget(chatId);
        outcome = await attempt();
      }
      if (outcome.aborted) {
        if (outcome.timedOut) {
          io.log(`companion: a turn for ${chatId} ran out of time and was ended`);
          if (answers)
            await io
              .deliver(chatId, {
                text: "Essa demorou demais e eu parei. Me pede de novo se ainda precisar.",
                files: [],
                svgs: [],
                format: "text",
                final: true,
              })
              .catch(() => {});
        } else io.log(`companion: a turn for ${chatId} was stopped`);
        return;
      }
      // A failure before the agent started (a refused login makes the CLI exit at once) is
      // read like one after it: she is told to log in again, a watch turn included.
      const result = outcome.started
        ? outcome.result
        : {
            ok: false,
            // Only stderr's error lines: a notice that merely mentions authentication (an MCP
            // server's) is not a refused login.
            text: [
              String(outcome.error ?? "the agent did not start"),
              ...outcome.stderrText
                .split("\n")
                .filter((l) =>
                  /^\s*(error\b|invalid api key|not logged in)|please run \/login/i.test(l),
                ),
            ].join("\n"),
          };
      if (!result) return;
      if (!result.ok) {
        io.log(`companion: the turn ended on an error: ${redact(result.text).slice(0, 300)}`);
        let said = failureText(result.text);
        if (!outcome.started && said.startsWith("Não consegui terminar"))
          said = "Não consegui falar com o Claude agora. O log do serviço diz por quê.";
        if (answers)
          await io
            .deliver(chatId, { text: said, files: [], svgs: [], format: "markdown", final: true })
            .catch((err) =>
              io.log(`companion: the failure notice could not be sent: ${redact(String(err))}`),
            );
        else if (said.includes("setup-token") && !this.toldLogin) {
          // The watch cannot reach Claude: she hears it once, not hours later when she writes.
          await io.notify({ text: said, files: [], svgs: [], format: "markdown" }).then(
            () => {
              this.toldLogin = true;
            },
            (err) =>
              io.log(`companion: the login notice could not be sent: ${redact(String(err))}`),
          );
        }
        return;
      }
      this.toldLogin = false;
      if (!answers) return;
      const text = answerText(result.text);
      if (!text) return;
      try {
        await io.deliver(chatId, { text, files: [], svgs: [], format: "markdown", final: true });
      } catch (err) {
        io.log(`companion: the answer could not be sent: ${redact(String(err))}`);
      }
    } catch (err) {
      io.log(`companion: the agent failed: ${redact(String(err))}`);
      if (answers)
        await Promise.resolve()
          .then(() =>
            io.deliver(chatId, {
              text: "Não consegui falar com o Claude agora. O log do serviço diz por quê.",
              files: [],
              svgs: [],
              format: "text",
              final: true,
            }),
          )
          .catch(() => {});
    } finally {
      if (typing) clearInterval(typing);
    }
  }
}
