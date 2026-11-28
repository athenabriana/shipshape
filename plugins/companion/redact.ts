/**
 * The service's credentials, kept out of every log line, every message to Telegram and
 * every child process that does not need them.
 *
 * Part of the companion plugin, Apache License, Version 2.0 (see LICENSE and NOTICE).
 *
 * Two tokens live in the state folder's `.env`: the bot's (`TELEGRAM_BOT_TOKEN`) and
 * Claude's (`CLAUDE_CODE_OAUTH_TOKEN`, from `claude setup-token`). The Claude Code process
 * the Agent SDK starts needs the second one and never the first; the transcriber, the
 * watch and the merge gate need neither.
 */

/** Variables that hold a credential of the service's own. */
export const SECRET_VARS = [
  "TELEGRAM_BOT_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
];

/**
 * GitHub tokens: masked like the service's own. They reach only a child that runs `gh`
 * (the watch, the merge gate, the agent's Claude Code process), never the transcriber or
 * any other helper.
 */
export const MASKED_VARS = [
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GH_ENTERPRISE_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
];

type Env = Record<string, string | undefined>;

/** Secrets known by value, not by a variable: gh's keyring token, read once at start. */
const EXTRA: string[] = [];
export function addSecret(value: string): void {
  if (value.trim().length >= 8 && !EXTRA.includes(value.trim())) EXTRA.push(value.trim());
}

/** The values to mask: each secret's trimmed form first, then the raw value, never a short string. */
export function secretsOf(env: Env = process.env): string[] {
  const values = [...SECRET_VARS, ...MASKED_VARS].flatMap((k) => {
    const v = env[k];
    return v ? [v.trim(), v] : [];
  });
  values.push(...EXTRA);
  return [...new Set(values)].filter((v) => v.length >= 8);
}

/** Masks every secret in the text. */
export function redact(text: string, secrets: string[] = secretsOf()): string {
  return secrets.reduce((out, secret) => out.split(secret).join("<redacted>"), text);
}

/** The environment for a child process: the parent's, minus every credential named above. */
export function childEnv(env: Env = process.env, keep: string[] = []): Env {
  const out: Env = {};
  for (const [k, v] of Object.entries(env)) {
    if ((SECRET_VARS.includes(k) || MASKED_VARS.includes(k)) && !keep.includes(k)) continue;
    out[k] = v;
  }
  return out;
}
