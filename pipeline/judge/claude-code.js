// The Claude Code judge backend (SQRAP_JUDGE_BACKEND=claude-code, or
// `--judge claude-code`): every structured call goes through the owner's own
// logged-in `claude` CLI in headless mode (`claude -p`), i.e. their Claude
// subscription, instead of an API key or AI Gateway. No token is ever read or
// copied: the CLI authenticates itself.
//
// One call = one `claude -p` process with the same system prompt and JSON
// schema the SDK backend sends. Image blocks become JPEG files in a temp
// directory that the CLI may read (its Read tool, nothing else); text blocks
// stay inline, in order, with a pointer to each file. The answer is the
// result's `structured_output`, which the caller validates as before.
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { SchemaError } from "./schema.js";

export const CLAUDE_CODE_MODEL = "claude-code"; // what events and quality notes record

export const claudeBin = () => process.env.SQRAP_CLAUDE_BIN || "claude";
const timeoutMs = () => {
  const n = Number(process.env.SQRAP_CLAUDE_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 5 * 60 * 1000;
};

// The subscription's usage or rate limit ("Claude AI usage limit reached",
// "5-hour limit reached ∙ resets 3pm", "You've hit your limit", a 429). The
// run stops its AI work and leaves the remaining sites queued.
export class ClaudeCodeLimit extends Error {
  constructor(message) {
    super(`Claude Code usage limit: ${message}`);
    this.code = "usage_limit";
    this.status = 429;
  }
}

// No `claude` on PATH (or SQRAP_CLAUDE_BIN points nowhere).
export class ClaudeCodeMissing extends Error {
  constructor() {
    super(`\`${claudeBin()}\` was not found on PATH: install Claude Code and log in (\`claude\`, then /login), or set SQRAP_CLAUDE_BIN`);
    this.code = "claude_missing";
  }
}

// The CLI is not logged in, or its login was refused. Every later call would
// fail the same way, so it counts like a 401 from the API.
export class ClaudeCodeAuth extends Error {
  constructor(message) {
    super(`Claude Code is not logged in: ${message} (run \`claude\` and /login on this machine)`);
    this.code = "claude_auth";
    this.status = 401;
  }
}

const LIMIT_RE = /usage limit|rate limit|limit reached|hit your limit|limit will reset|resets? (at|in)\b|\b429\b/i;
const AUTH_RE = /not logged in|please run \/login|invalid api key|authentication|oauth token|unauthori[sz]ed|\b401\b/i;

// Classifies a failed run from the CLI's result text, stderr and exit code.
function failure(text, code) {
  const t = String(text || "").trim().slice(0, 300) || `claude exited with code ${code}`;
  if (LIMIT_RE.test(t)) return new ClaudeCodeLimit(t);
  if (AUTH_RE.test(t)) return new ClaudeCodeAuth(t);
  const err = new Error(`claude: ${t}`);
  err.code = "claude_error";
  return err;
}

// Runs the CLI with `args`, `input` on stdin. Resolves { code, stdout, stderr }.
function exec(args, { input = "", cwd, timeout = timeoutMs() } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(claudeBin(), args, { cwd, stdio: ["pipe", "pipe", "pipe"], env: process.env });
    } catch (err) {
      reject(err.code === "ENOENT" ? new ClaudeCodeMissing() : err);
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeout);
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.stdin.on("error", () => {}); // a CLI that exits early closes stdin
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err.code === "ENOENT" ? new ClaudeCodeMissing() : err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        const err = new Error(`claude did not answer within ${Math.round(timeout / 1000)}s`);
        err.code = "claude_timeout";
        reject(err);
      } else resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

// Checks that the CLI is installed (`claude --version`). Throws ClaudeCodeMissing.
export async function claudeCodeVersion() {
  const { code, stdout, stderr } = await exec(["--version"], { timeout: 30 * 1000 });
  if (code !== 0) throw failure(stderr || stdout, code);
  return stdout.trim();
}

// Claude Code takes model aliases; the judge's and helper's model ids map onto
// them, so SQRAP_JUDGE_MODEL / SQRAP_HELPER_MODEL still choose the tier.
export function cliModel(model) {
  const m = String(model);
  for (const alias of ["haiku", "opus", "fable", "sonnet"]) if (m.includes(alias)) return alias;
  return "sonnet";
}

// Adds the CLI's token counts (when it reports them) to `usage`.
function addUsage(total, u) {
  for (const k of ["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]) {
    total[k] = (total[k] ?? 0) + (u?.[k] ?? 0);
  }
}

// One structured call through `claude -p`. `content` is the SDK's content
// array (text and base64 image blocks). Returns the unvalidated structured
// answer; throws SchemaError when the CLI gave none matching `schema`,
// ClaudeCodeLimit / ClaudeCodeAuth / ClaudeCodeMissing as above, and a plain
// Error for anything else (the caller leaves the site as it was).
export async function askClaudeCode({ system, content, schema, model, usage = {} }) {
  const dir = await mkdtemp(path.join(tmpdir(), "sqrap-judge-"));
  try {
    const parts = [];
    const files = [];
    for (const block of content) {
      if (block.type === "image") {
        const file = path.join(dir, `image-${files.length + 1}.jpg`);
        await writeFile(file, Buffer.from(block.source.data, "base64"));
        files.push(file);
        parts.push(`[Image ${files.length}: ${file}]`);
      } else if (block.type === "text") parts.push(block.text);
    }
    const prompt = [
      ...parts,
      "",
      files.length
        ? `Before answering, open each of the ${files.length} image files listed above with the Read tool; each one stands where its [Image N] line is. Then answer only through the structured output.`
        : "Answer only through the structured output.",
    ].join("\n");
    const args = [
      "-p",
      "--output-format", "json",
      "--json-schema", JSON.stringify(schema),
      "--system-prompt", system,
      "--model", cliModel(model),
      "--tools", "Read",
      "--allowedTools", "Read",
      "--add-dir", dir,
      "--no-session-persistence",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--max-turns", String(files.length + 6),
    ];
    const { code, stdout, stderr } = await exec(args, { input: prompt, cwd: dir });
    let result;
    try {
      result = JSON.parse(stdout.trim().split("\n").filter(Boolean).at(-1) ?? "");
      if (Array.isArray(result)) result = result.findLast((m) => m?.type === "result");
    } catch {
      result = null;
    }
    if (!result || typeof result !== "object") throw failure(stderr || stdout, code);
    addUsage(usage, result.usage);
    if (result.subtype === "error_max_structured_output_retries") throw new SchemaError("no valid structured output from claude");
    if (result.is_error || (result.subtype && result.subtype !== "success")) {
      throw failure([result.result, ...(result.errors ?? []), stderr].filter(Boolean).join(" "), code);
    }
    if (result.structured_output == null) throw new SchemaError("claude returned no structured output");
    return result.structured_output;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
