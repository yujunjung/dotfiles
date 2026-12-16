#!/usr/bin/env node
/**
 * The engine behind the inline agent of fish (config/fish/conf.d/inline_agent.fish):
 * turns requests typed at the prompt into commands, with pi's SDK.
 *
 *   inline-agent.ts serve --dir DIR --notify PID [--idle MINUTES]
 *
 * One engine serves one shell and holds its conversation, so that a request
 * can refine or follow up the last one; pi keeps the conversations, and a
 * request can name one to take up. The agent may run commands in the
 * shell's language, each after the user approves it. It stops when PID is
 * gone, or after --idle minutes (10) without a request.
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

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, platform, arch } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const REQUEST_FORMAT = "inline-agent-request 1";
const STATE_FORMAT = "inline-agent-state 2";
const STREAM_WRITE_MS = 100;
const LIVENESS_MS = 2000;
const TOOL_OUTPUT_LIMIT = 8000;
const SHELL_TIMEOUT_MS = 120_000;
const SESSION_DIR = join(
  process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state"),
  "inline-agent",
  "sessions",
);

// Signals can arrive before the SDK has loaded, and SIGUSR2 would otherwise
// end the process. The handler is installed first; ready is written after it.
let wakeUp = () => {};
process.on("SIGUSR2", () => wakeUp());

const { values: options } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: "string" },
    notify: { type: "string" },
    idle: { type: "string", default: "10" },
  },
});
if (!options.dir || !options.notify) {
  process.stderr.write("usage: inline-agent.ts serve --dir DIR --notify PID [--idle MINUTES]\n");
  process.exit(2);
}
const dir = options.dir;
const shellPid = Number(options.notify);
const idleMs = Number(options.idle) * 60_000;

// pi installs its packages under its own directory; use the version its
// command line runs, so that settings and credentials match.
const piAgentDir = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
const piVersion = readFileSync(join(piAgentDir, "install", "current-version"), "utf8").trim();
const piModules = join(piAgentDir, "install", "releases", piVersion, "node_modules");

async function importPiPackage(name: string) {
  const packageDir = join(piModules, name);
  const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  let entry = manifest.exports?.["."] ?? manifest.exports ?? manifest.main;
  if (typeof entry === "object") {
    entry = entry.import ?? entry.default;
  }
  return import(pathToFileURL(join(packageDir, entry)).href);
}

const pi = await importPiPackage("@earendil-works/pi-coding-agent");
const { Type } = await importPiPackage("typebox");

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
- When unsure whether a program is installed, call command_lookup, and prefer
  programs that are. When unsure of its options, call command_help.
- Call web_search only for what you cannot know: new tools, current versions,
  services' APIs.
- When the request is ambiguous in a way that changes the command, call
  ask_user with one short question and two to five options. Otherwise do not ask.
- When the user asks a question rather than for a task, answer in plain text
  without markdown headings: at most three short lines for a comment, at most
  about fifteen for the agent command. The user can reply to a text answer;
  a proposed command ends the conversation, until they comment again.
- A follow-up refines the last command: propose the whole new command.`;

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
    fields.push(["ask", job.asks], ["run", job.run ?? ""], ["reason", job.reason ?? ""]);
  }
  if (job.status === "done") {
    fields.push(["command", job.command ?? ""]);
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

const tools = [
  {
    name: "propose_command",
    label: "Propose command",
    description: "Put a fish command on the user's command line for review. Ends your turn.",
    parameters: Type.Object({ command: Type.String({ description: "One line of fish" }) }),
    async execute(_id: string, params: { command: string }) {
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
      "Run a fish command in the working directory, once the user approves it, and return its exit status and output. It has no terminal input.",
    parameters: Type.Object({
      command: Type.String(),
      reason: Type.String({ description: "Why, in a few words, for the user" }),
    }),
    async execute(toolCallId: string, params: { command: string; reason: string }, signal?: AbortSignal) {
      if (!approveAll) {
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
      return args?.command ?? "";
    case "command_lookup":
      return (args?.names ?? []).join(" ");
    case "command_help":
      return args?.name ?? "";
    case "web_search":
      return args?.query ?? "";
  }
  return undefined;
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
  getAppendSystemPrompt: () => [],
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
  let prompt = `Typed as ${source}, in ${cwd}\n\n${value("text")}`;
  const file = value("session");
  const following = kind === "chat" || kind === "refine";
  if (following && file && file !== session?.sessionFile) {
    await newSession(cwd, file);
  } else if (!(following && session)) {
    await newSession(cwd);
  }
  if (kind === "refine") {
    prompt = `Typed as ${source}, in ${cwd}, after the command line read: ${value("command")}\n\n${value("text")}`;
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
