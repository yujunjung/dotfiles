#!/usr/bin/env node
/**
 * The engine behind the inline agent of fish (config/fish/conf.d/inline_agent.fish):
 * turns requests typed at the prompt into commands, with pi's SDK.
 *
 *   inline-agent.ts serve --dir DIR --notify PID [--idle MINUTES]
 *   inline-agent.ts open SESSION   the conversation in pi's own interface
 *
 * One engine serves one shell and holds its conversation, so that a request
 * can refine or follow up the last one; pi keeps the conversations, and a
 * request can name one to take up. The agent may run commands in the
 * shell's language: those that only look at once, others after the user
 * approves them (see check.ts). It stops when PID is gone, or after --idle
 * minutes (10) without a request.
 *
 * Files in DIR hold lines of a key, a space and a value. The first line names
 * the format and its version; a reader skips keys it does not know.
 *
 *   ready    the engine's pid, written once it takes requests
 *   request  written by the shell, which then sends the engine SIGUSR2 if
 *            ready names a live process; the engine reads it at start too
 *              inline-agent-request 1
 *              id 7
 *              kind new | refine | chat | answer | cancel
 *              source comment | command   new, refine and chat: how it was typed
 *              cwd /path          new, refine and chat
 *              text ...           the request, the refinement or the answer
 *              command ...        refine: the command line as it stands
 *              session FILE       chat and refine: the conversation to follow
 *                                 up, which the engine opens if it holds
 *                                 another
 *            chat follows up the conversation, or starts one if there is none.
 *            An answer to an approval is y or yes (run it), a or all (run this
 *            and what follows in the conversation), e or edit (put it on the
 *            command line instead), or anything else (do not, and tell the
 *            agent why).
 *   state    written by the engine on each change, which then sends PID SIGUSR1
 *              inline-agent-state 2
 *              id 7               the request it is about
 *              status running | asking | approve | done | answer | error | cancelled
 *              activity ...       running: the tool at work, if any
 *              input N            tokens sent to the model so far
 *              output N           tokens received so far
 *              session FILE       pi's session file, for `pi --session` and
 *                                 for taking the conversation up later
 *              trail STATE TOOL WHAT   once for each tool the agent used:
 *                                 STATE is running, ok, failed or declined
 *              text ...           running and answer: the reply so far, once
 *                                 for each line
 *              ask N              asking and approve: counts the questions of
 *                                 the request, to tell one from the next
 *              question ...       asking
 *              option ...         asking, once for each choice
 *              run ...            approve: the command to run
 *              reason ...         approve: why the agent wants to run it
 *              command ...        done
 *              error ...          error
 *
 * Values are single lines, except that text continues over several.
 *
 * Web search uses TinySearch and needs TINYFISH_API_KEY.
 */

import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, platform, arch } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { bashHabits, classify, syntaxErrors } from "./check.ts";

const REQUEST_FORMAT = "inline-agent-request 1";
const STATE_FORMAT = "inline-agent-state 2";
const STREAM_WRITE_MS = 100;
const LIVENESS_MS = 2000;
const TOOL_OUTPUT_LIMIT = 8000;
const SHELL_TIMEOUT_MS = 120_000;
const STATE_DIR = join(process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state"), "inline-agent");
const SESSION_DIR = join(STATE_DIR, "sessions");
// What the agent learned about the user, in every conversation's prompt; the
// limit keeps that cheap.
const MEMORY_FILE = join(STATE_DIR, "memory.md");
const MEMORY_LIMIT = 600;

// Signals can arrive before the SDK has loaded, and SIGUSR2 would otherwise
// end the process. The handler is installed first; ready is written after it.
let wakeUp = () => {};
process.on("SIGUSR2", () => wakeUp());

const USAGE = `usage: inline-agent.ts serve --dir DIR --notify PID [--idle MINUTES]
       inline-agent.ts open SESSION
`;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: "string" },
    notify: { type: "string" },
    idle: { type: "string", default: "10" },
  },
});
if (positionals[0] === "open" && positionals.length === 2) {
  // the pi this engine runs, whichever pi is on PATH
  const cli = new URL("bundle/cli.js", import.meta.resolve("@earendil-works/pi-coding-agent"));
  process.on("SIGINT", () => {});
  const run = spawnSync(process.execPath, [fileURLToPath(cli), "--session", positionals[1]], {
    stdio: "inherit",
    env: { ...process.env, PI_SKIP_VERSION_CHECK: "1" },
  });
  process.exit(run.status ?? 1);
}
if (positionals[0] !== "serve" || positionals.length !== 1 || !options.dir || !options.notify) {
  process.stderr.write(USAGE);
  process.exit(2);
}
const dir = options.dir;
const shellPid = Number(options.notify);
const idleMs = Number(options.idle) * 60_000;

const pi = await import("@earendil-works/pi-coding-agent");
const { Type } = await import("typebox");

const SYSTEM_PROMPT = `You turn requests typed at a fish shell prompt into fish commands.
The shell runs on ${platform()} ${arch()}. Each request names its working
directory and how it was typed.

Your main job is to write the command, not to run it:
- End with propose_command whenever a command does what the user asks. Put it
  on a single line (join steps with ; or and/or), and do not explain it in text.
- Use shell only to look up a fact the command depends on and you cannot get
  otherwise, such as whether a file, branch or container exists. Keep those
  commands read-only. Never use shell to do the task itself, unless the user
  typed it with the agent command and asked you to do or run it.
- When the request is ambiguous in a way that changes the command, call
  ask_user with one short question and two to five options. Otherwise do not ask.
- When the user asks a question rather than for a task, answer in plain text
  without markdown headings: at most three short lines for a comment, at most
  about fifteen for the agent command. The user can reply to a text answer;
  a proposed command ends the conversation, until they comment again.
- A follow-up refines the last command: propose the whole new command.
- With remember, keep lasting facts about the user's setup and habits that
  you learned from them or found, such as which tools they use instead of
  others; not facts about one task. Keep it to a few short lines. When a
  remembered fact turns out wrong, fix it, or ask when unsure.`;

function readMemory() {
  return existsSync(MEMORY_FILE) ? readFileSync(MEMORY_FILE, "utf8").trim() : "";
}

// Read as each conversation starts, so that it holds what others saved.
function memoryPrompt() {
  const memory = readMemory();
  if (!memory) {
    return "Your memory is empty.";
  }
  return `Your memory:\n${memory}`;
}

// Guidance that is a matter of taste rather than of how the shell and the
// engine work together, from APPEND_SYSTEM.md next to this file, if any.
const APPEND_FILE = new URL("APPEND_SYSTEM.md", import.meta.url);
const APPENDED_PROMPT = existsSync(APPEND_FILE) ? [readFileSync(APPEND_FILE, "utf8").trim()] : [];

// Guides the agent loads when a task needs them, so that a simple request
// does not pay for them: skills/NAME.md, described by its first line.
const SKILLS_DIR = new URL("skills/", import.meta.url);
const SKILLS = new Map<string, string>();
if (existsSync(SKILLS_DIR)) {
  for (const file of readdirSync(SKILLS_DIR)) {
    if (file.endsWith(".md")) {
      const text = readFileSync(new URL(file, SKILLS_DIR), "utf8");
      SKILLS.set(file.slice(0, -3), text.split("\n")[0].replace(/^#\s*/, ""));
    }
  }
}

// ---- files shared with the shell ----

function readFields(path: string) {
  const fields = new Map<string, string[]>();
  const lines = readFileSync(path, "utf8").split("\n");
  for (const line of lines.slice(1)) {
    const space = line.indexOf(" ");
    if (space < 0) {
      continue;
    }
    const key = line.slice(0, space);
    const values = fields.get(key) ?? [];
    values.push(line.slice(space + 1));
    fields.set(key, values);
  }
  return { format: lines[0], fields };
}

type Fields = Array<[string, string | number]>;

function writeState(fields: Fields) {
  const lines = [STATE_FORMAT];
  for (const [key, value] of fields) {
    lines.push(`${key} ${String(value).replace(/\n/g, " ")}`);
  }
  const path = join(dir, "state");
  writeFileSync(`${path}.tmp`, lines.join("\n") + "\n");
  renameSync(`${path}.tmp`, path);
  try {
    process.kill(shellPid, "SIGUSR1");
  } catch {
    stop();
  }
}

function stop() {
  try {
    unlinkSync(join(dir, "ready"));
  } catch {}
  process.exit(0);
}

// ---- the request in progress ----

type TrailEntry = { state: "running" | "ok" | "failed" | "declined"; tool: string; what: string };

type Job = {
  id: string;
  cwd: string;
  status: string;
  activity: string;
  input: number;
  output: number;
  trail: Map<string, TrailEntry>;
  text: string;
  command?: string;
  asks: number;
  question?: string;
  options?: string[];
  run?: string;
  reason?: string;
  error?: string;
  answer?: (text: string) => void;
};
let job: Job | undefined;
let session: any;

function writeJob() {
  if (!job) {
    return;
  }
  const fields: Fields = [
    ["id", job.id],
    ["status", job.status],
    ["activity", job.activity],
    ["input", job.input],
    ["output", job.output],
  ];
  if (session?.sessionFile) {
    fields.push(["session", session.sessionFile]);
  }
  for (const entry of job.trail.values()) {
    fields.push(["trail", `${entry.state} ${entry.tool} ${entry.what}`]);
  }
  // Streamed text starts as the final one does, so that a reader can
  // print lines as they come.
  const text = job.text.replace(/^\s+/, "");
  if ((job.status === "running" || job.status === "answer") && text) {
    for (const line of text.split("\n")) {
      fields.push(["text", line]);
    }
  }
  if (job.status === "asking") {
    fields.push(["ask", job.asks], ["question", job.question ?? ""]);
    for (const option of job.options ?? []) {
      fields.push(["option", option]);
    }
  }
  if (job.status === "approve") {
    fields.push(["ask", job.asks], ["reason", job.reason ?? ""]);
    // a line each, as fields hold one line
    for (const line of (job.run ?? "").split("\n")) {
      fields.push(["run", line]);
    }
  }
  if (job.status === "done") {
    for (const line of (job.command ?? "").split("\n")) {
      fields.push(["command", line]);
    }
  }
  if (job.status === "error") {
    fields.push(["error", job.error ?? "the model failed"]);
  }
  writeState(fields);
}

// Streamed text changes too often to write each piece.
let streamTimer: NodeJS.Timeout | undefined;
function writeJobSoon() {
  if (streamTimer) {
    return;
  }
  streamTimer = setTimeout(() => {
    streamTimer = undefined;
    writeJob();
  }, STREAM_WRITE_MS);
}

// Puts a question to the user through the shell and waits for the answer.
function ask(signal: AbortSignal | undefined, pose: (current: Job) => void): Promise<string> {
  const current = job;
  if (!current) {
    return Promise.reject(new Error("no request to ask about"));
  }
  return new Promise<string>((resolve, reject) => {
    current.asks += 1;
    pose(current);
    current.answer = (text) => {
      current.status = "running";
      current.answer = undefined;
      writeJob();
      resolve(text);
    };
    signal?.addEventListener("abort", () => reject(new Error("cancelled")));
    writeJob();
  });
}

// ---- tools ----

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    const child = execFile(file, args, { maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      const output = (stdout + stderr).slice(0, TOOL_OUTPUT_LIMIT);
      resolve(output || (error ? String(error.message) : ""));
    });
    child.stdin?.end();
  });
}

function runShell(command: string, cwd: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    // Not interactive: without a terminal, an interactive fish stops at the
    // first pipeline for job control.
    const child = execFile(
      "fish",
      ["--command", command],
      { cwd, signal, timeout: SHELL_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (error: any, stdout, stderr) => {
        const status = error ? (error.code ?? error.signal ?? "failed") : 0;
        const output = (stdout + stderr).slice(-TOOL_OUTPUT_LIMIT);
        resolve(`exit status ${status}\n${output}`);
      },
    );
    child.stdin?.end();
  });
}

function textResult(text: string, terminate = false) {
  return { content: [{ type: "text", text }], details: {}, terminate };
}

// Set by an answer of "a", for the rest of the conversation.
let approveAll = false;
// Tool calls the user did not let run, or took to the command line, for the trail.
const declined = new Set<string>();

// Commands the agent was told about and sent again unchanged: the bash
// habits are guesses, and the agent may know better.
const insisted = new Set<string>();

// Why the command should not reach the user as it is, if it should not.
async function commandProblem(command: string): Promise<string | undefined> {
  const errors = await syntaxErrors(command);
  if (errors) {
    return `fish cannot parse it.\n${errors}\nFix it; load_skill fish has the syntax.`;
  }
  const habits = bashHabits(command);
  if (habits.length === 0 || insisted.has(command)) {
    return undefined;
  }
  insisted.add(command);
  return `${habits.join("; ")}.\nFix it, or send the same command again if it is right.`;
}

const tools = [
  {
    name: "propose_command",
    label: "Propose command",
    description: "Put a fish command on the user's command line for review. Ends your turn.",
    parameters: Type.Object({ command: Type.String({ description: "One line of fish" }) }),
    async execute(_id: string, params: { command: string }) {
      const problem = await commandProblem(params.command);
      if (problem) {
        return textResult(`Not on the command line: ${problem}`);
      }
      if (job) {
        job.command = params.command;
      }
      return textResult("The command is on the user's command line.", true);
    },
  },
  {
    name: "ask_user",
    label: "Ask user",
    description: "Ask the user one question at their prompt and wait for the answer.",
    parameters: Type.Object({
      question: Type.String(),
      options: Type.Optional(Type.Array(Type.String(), { description: "Two to five choices" })),
    }),
    async execute(_id: string, params: { question: string; options?: string[] }, signal?: AbortSignal) {
      const answer = await ask(signal, (current) => {
        current.status = "asking";
        current.question = params.question;
        current.options = params.options ?? [];
      });
      return textResult(`The user answered: ${answer}`);
    },
  },
  {
    name: "command_lookup",
    label: "Command lookup",
    description:
      "Tell whether names are programs on PATH, fish functions or aliases, builtins, or unknown, in the user's shell.",
    parameters: Type.Object({ names: Type.Array(Type.String()) }),
    async execute(_id: string, params: { names: string[] }) {
      const script = `for name in $argv
    switch (type --type -- $name 2>/dev/null)
        case file
            echo "$name: program at "(command --search -- $name)
        case function
            echo "$name: fish function or alias"
        case builtin
            echo "$name: fish builtin"
        case '*'
            echo "$name: not found"
    end
end`;
      // Interactive, for the user's functions and aliases; builtins only, so
      // that job control without a terminal does not stop it.
      return textResult(await run("fish", ["--interactive", "--command", script, ...params.names]));
    },
  },
  {
    name: "command_help",
    label: "Command help",
    description: "Read a program's manual page, or its tldr page when it has no manual.",
    parameters: Type.Object({ name: Type.String() }),
    async execute(_id: string, params: { name: string }) {
      const manual = await run("sh", ["-c", 'MANPAGER=cat MANWIDTH=100 man "$1" 2>/dev/null | col -b', "sh", params.name]);
      if (manual.trim()) {
        return textResult(manual);
      }
      return textResult((await run("tldr", [params.name])) || `No manual for ${params.name}.`);
    },
  },
  {
    name: "shell",
    label: "Shell",
    description:
      "Run a fish command in the working directory and return its exit status and output. One that may change something waits for the user's approval. It has no terminal input.",
    parameters: Type.Object({
      command: Type.String(),
      reason: Type.String({ description: "Why, in a few words, for the user" }),
    }),
    async execute(toolCallId: string, params: { command: string; reason: string }, signal?: AbortSignal) {
      const problem = await commandProblem(params.command);
      if (problem) {
        return textResult(`Not run: ${problem}`);
      }
      const risk = classify(params.command);
      if (risk === "danger" || (risk === "write" && !approveAll)) {
        const answer = (
          await ask(signal, (current) => {
            current.status = "approve";
            current.run = params.command;
            current.reason = params.reason;
          })
        ).trim();
        const word = answer.toLowerCase();
        if (word === "a" || word === "all") {
          approveAll = true;
        } else if (word === "e" || word === "edit") {
          declined.add(toolCallId);
          if (job) {
            job.command = params.command;
          }
          return textResult("The user put the command on their command line, to run it themselves.", true);
        } else if (word !== "y" && word !== "yes") {
          declined.add(toolCallId);
          return textResult(
            `The user did not let it run. They said: ${answer}\nUnless that asks for something else, propose the command instead, for them to run.`,
          );
        }
      }
      return textResult(await runShell(params.command, job?.cwd ?? process.cwd(), signal));
    },
  },
  {
    name: "load_skill",
    label: "Load skill",
    description: `Load a guide when the task needs it: ${[...SKILLS].map(([name, about]) => `${name} (${about})`).join(", ")}.`,
    parameters: Type.Object({ name: Type.String() }),
    async execute(_id: string, params: { name: string }) {
      if (!SKILLS.has(params.name)) {
        return textResult(`No skill ${params.name}.`);
      }
      return textResult(readFileSync(new URL(`${params.name}.md`, SKILLS_DIR), "utf8"));
    },
  },
  {
    name: "remember",
    label: "Remember",
    description: `Replace your memory with MEMORY, at most ${MEMORY_LIMIT} characters.`,
    parameters: Type.Object({ memory: Type.String() }),
    async execute(_id: string, params: { memory: string }) {
      const memory = params.memory.trim();
      if (memory.length > MEMORY_LIMIT) {
        throw new Error(`Not saved: ${memory.length} characters. Merge or drop lines to stay within ${MEMORY_LIMIT}.`);
      }
      mkdirSync(STATE_DIR, { recursive: true });
      writeFileSync(`${MEMORY_FILE}.tmp`, memory ? `${memory}\n` : "");
      renameSync(`${MEMORY_FILE}.tmp`, MEMORY_FILE);
      return textResult("Saved.");
    },
  },
  {
    name: "web_search",
    label: "Web search",
    description: "Search the web. Returns titles, links and snippets.",
    parameters: Type.Object({ query: Type.String() }),
    async execute(_id: string, params: { query: string }, signal?: AbortSignal) {
      const key = process.env.TINYFISH_API_KEY;
      if (!key) {
        return textResult("Web search is not set up (no TINYFISH_API_KEY).");
      }
      const url = new URL("https://api.search.tinyfish.ai");
      url.searchParams.set("query", params.query);
      const response = await fetch(url, { headers: { "X-API-Key": key }, signal });
      if (!response.ok) {
        return textResult(`Web search failed: HTTP ${response.status} ${await response.text()}`.slice(0, 500));
      }
      const body = await response.json();
      const lines = [];
      for (const result of body.results ?? []) {
        lines.push(`${result.title}\n${result.url}\n${result.snippet ?? ""}\n`);
      }
      return textResult(lines.join("\n").slice(0, TOOL_OUTPUT_LIMIT) || "No results.");
    },
  },
];

// What the trail shows of a tool call; the user sees the rest elsewhere.
function trailWhat(tool: string, args: any): string | undefined {
  switch (tool) {
    case "shell":
      return (args?.command ?? "").replaceAll("\n", " ↵ ");
    case "command_lookup":
      return (args?.names ?? []).join(" ");
    case "command_help":
      return args?.name ?? "";
    case "web_search":
      return args?.query ?? "";
    case "load_skill":
      return args?.name ?? "";
    case "remember":
      return memoryChange(args?.memory ?? "");
  }
  return undefined;
}

// The lines that remember adds, or that it removes, for the trail
function memoryChange(memory: string) {
  const before = readMemory().split("\n");
  const after = memory.trim().split("\n");
  const added = after.filter((line) => line && !before.includes(line));
  if (added.length > 0) {
    return added.join(" · ");
  }
  const removed = before.filter((line) => line && !after.includes(line));
  return removed.map((line) => `-${line}`).join(" · ");
}

// ---- the conversation ----

const resourceLoader = {
  getExtensions: () => ({ extensions: [], errors: [], runtime: pi.createExtensionRuntime() }),
  getSkills: () => ({ skills: [], diagnostics: [] }),
  getPrompts: () => ({ prompts: [], diagnostics: [] }),
  getThemes: () => ({ themes: [], diagnostics: [] }),
  getAgentsFiles: () => ({ agentsFiles: [] }),
  getSystemPrompt: () => SYSTEM_PROMPT,
  getSystemPromptSource: () => undefined,
  getAppendSystemPrompt: () => [...APPENDED_PROMPT, memoryPrompt()],
  getAppendSystemPromptSources: () => [],
  extendResources: () => {},
  reload: async () => {},
};

function onSessionEvent(event: any) {
  const current = job;
  if (!current) {
    return;
  }
  switch (event.type) {
    case "message_start":
      if (event.message?.role === "assistant") {
        current.text = "";
      }
      break;
    case "message_update":
      if (event.assistantMessageEvent?.type === "text_delta") {
        current.text += event.assistantMessageEvent.delta;
        writeJobSoon();
      }
      break;
    case "message_end":
      if (event.message?.role === "assistant") {
        const usage = event.message.usage ?? {};
        current.input += (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
        current.output += usage.output ?? 0;
        writeJob();
      }
      break;
    case "tool_execution_start": {
      current.activity = event.toolName;
      const what = trailWhat(event.toolName, event.args);
      if (what !== undefined) {
        current.trail.set(event.toolCallId, { state: "running", tool: event.toolName, what });
      }
      writeJob();
      break;
    }
    case "tool_execution_end": {
      current.activity = "";
      const entry = current.trail.get(event.toolCallId);
      if (entry) {
        entry.state = declined.has(event.toolCallId) ? "declined" : event.isError ? "failed" : "ok";
      }
      writeJob();
      break;
    }
  }
}

// Starts a conversation, or takes up the one in FILE.
async function newSession(cwd: string, file?: string) {
  session?.dispose();
  approveAll = false;
  mkdirSync(SESSION_DIR, { recursive: true });
  // pi writes the file only once the model has answered.
  const sessionManager =
    file && existsSync(file)
      ? pi.SessionManager.open(file, SESSION_DIR, cwd)
      : pi.SessionManager.create(cwd, SESSION_DIR);
  // The thinking level comes from pi's settings, like the model.
  const created = await pi.createAgentSession({
    cwd,
    resourceLoader,
    tools: tools.map((tool) => tool.name),
    customTools: tools,
    sessionManager,
  });
  session = created.session;
  session.subscribe(onSessionEvent);
}

async function runJob(id: string, cwd: string, prompt: string) {
  const current: Job = {
    id,
    cwd,
    status: "running",
    activity: "",
    input: 0,
    output: 0,
    trail: new Map(),
    text: "",
    asks: 0,
  };
  job = current;
  writeJob();

  try {
    await session.prompt(prompt);
    if (current.status === "cancelled") {
      return;
    }
    const last = session.messages.findLast((message: any) => message.role === "assistant");
    if (current.command !== undefined) {
      current.status = "done";
    } else if (last?.stopReason === "error") {
      current.status = "error";
      current.error = last.errorMessage;
    } else {
      current.status = "answer";
      current.text = (session.getLastAssistantText() ?? "").trim();
    }
  } catch (error) {
    if (current.status === "cancelled") {
      return;
    }
    current.status = "error";
    current.error = String((error as Error).message ?? error);
  }
  clearTimeout(streamTimer);
  streamTimer = undefined;
  if (job === current) {
    writeJob();
  }
}

// ---- requests ----

let lastRequestAt = Date.now();
let lastRequestId = "";

async function handleRequest() {
  const path = join(dir, "request");
  let request;
  try {
    request = readFields(path);
    unlinkSync(path);
  } catch {
    return;
  }
  const value = (key: string) => request.fields.get(key)?.[0] ?? "";
  const id = value("id");
  if (request.format !== REQUEST_FORMAT || id === lastRequestId) {
    return;
  }
  lastRequestId = id;
  lastRequestAt = Date.now();

  const kind = value("kind");
  if (kind === "answer") {
    job?.answer?.(value("text"));
    return;
  }
  const previous = job;
  job = undefined;
  if (previous && ["running", "asking", "approve"].includes(previous.status)) {
    previous.status = "cancelled";
    await session?.abort();
    writeState([["id", previous.id], ["status", "cancelled"]]);
  }
  if (kind === "cancel") {
    return;
  }

  const cwd = value("cwd") || process.cwd();
  const source = value("source") === "command" ? "the agent command" : "a comment on the command line";
  let prompt = `Typed as ${source}, in ${cwd}`;
  if (kind === "refine") {
    prompt += `, after the command line read: ${value("command")}`;
  }
  // what the request is likely about, as in "why did that fail?"
  const ran = request.fields.get("after-command");
  if (ran) {
    prompt += `\nThe last command run, which exited ${value("after-status")}:\n${ran.join("\n")}`;
  }
  prompt += `\n\n${value("text")}`;
  const file = value("session");
  const following = kind === "chat" || kind === "refine";
  if (following && file && file !== session?.sessionFile) {
    await newSession(cwd, file);
  } else if (!(following && session)) {
    await newSession(cwd);
  }
  // Not awaited: answers and cancels must get through while it runs.
  runJob(id, cwd, prompt);
}

let handling = Promise.resolve();
wakeUp = () => {
  handling = handling.then(handleRequest, handleRequest);
};

setInterval(() => {
  try {
    process.kill(shellPid, 0);
  } catch {
    // The shell had no chance to remove the directory.
    rmSync(dir, { recursive: true, force: true });
    stop();
  }
  // A shell that took over the pid, as after exec fish, removed it.
  if (!existsSync(dir)) {
    stop();
  }
  const working = job && ["running", "asking", "approve"].includes(job.status);
  if (!working && Date.now() - lastRequestAt > idleMs) {
    stop();
  }
}, LIVENESS_MS);
// Started from the shell's event handlers, the engine shares the terminal's
// process group, so Ctrl-C reaches it too. The shell cancels by request.
process.on("SIGINT", () => {});
process.on("SIGTERM", stop);
process.on("SIGHUP", stop);

writeFileSync(join(dir, "ready"), `${process.pid}\n`);
wakeUp();
