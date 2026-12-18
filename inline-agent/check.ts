/**
 * What the engine can tell about a fish command without running it.
 */

import { execFile } from "node:child_process";

// What fish reports about the command, without running it; empty when it
// parses.
export function syntaxErrors(command: string): Promise<string> {
  return new Promise((resolve) => {
    const child = execFile("fish", ["--no-config", "--no-execute", "--command", command], (error, _stdout, stderr) => {
      resolve(error ? stderr.trim() || error.message : "");
    });
    child.stdin?.end();
  });
}

// Bash that fish parses but reads otherwise. Quoted text is left out first:
// single-quoted for backticks, which double quotes do not protect in bash.
const BASH_HABITS: Array<[RegExp, boolean, string]> = [
  [/`/, false, "backticks are plain characters in fish: use (command) or $(command)"],
  [/\[\[/, true, "fish has no [[ ]]: use test or [ ]"],
  [/<\(/, true, "fish has no <(command): use (command | psub)"],
];

export function bashHabits(command: string): string[] {
  const outsideSingle = command.replace(/'(?:\\.|[^'\\])*'/g, "''");
  const outsideAny = outsideSingle.replace(/"(?:\\.|[^"\\])*"/g, '""');
  const found = [];
  for (const [pattern, unquoted, problem] of BASH_HABITS) {
    if (pattern.test(unquoted ? outsideAny : outsideSingle)) {
      found.push(problem);
    }
  }
  return found;
}

// read: only looks, so it runs without asking. write: may change something,
// so it runs once the user approves it, or approved all. danger: hard to
// undo, so the user approves each one.
export type Risk = "read" | "write" | "danger";

const DANGER = [
  /\b(sudo|doas|su|dd|shred|wipefs|fdisk|parted)\b/,
  /\bmkfs/,
  /\brm\s+(\S+\s+)*(-\S*[rRf]|--recursive|--force)/,
  /\b(chmod|chown|chgrp)\s+(\S+\s+)*-\S*R/,
  /\bgit\s+(\S+\s+)*push\b.*(\s-f\b|--force)/,
  /\bgit\s+(\S+\s+)*(reset\s+(\S+\s+)*--hard|clean\s+(\S+\s+)*-\S*f)/,
  /\b(curl|wget)\b[^|;]*\|\s*(sudo\s+)?(ba|z|da|fi)?sh\b/,
  />\s*\/dev\/(sd|nvme|disk|mmcblk)/,
];

type Allowed = (args: string[]) => boolean;
const anything: Allowed = () => true;
function without(...flags: string[]): Allowed {
  return (args) => !args.some((arg) => flags.some((flag) => arg === flag || arg.startsWith(flag + "=")));
}
function subcommands(...names: string[]): Allowed {
  return (args) => names.includes(args.find((arg) => !arg.startsWith("-")) ?? "");
}

const READ: Record<string, Allowed> = {
  basename: anything, bat: anything, cat: anything, cmp: anything, column: anything, comm: anything,
  contains: anything, count: anything, cut: anything, date: anything, df: anything, diff: anything,
  dirname: anything, du: anything, echo: anything, eza: anything, false: anything, file: anything,
  findmnt: anything, free: anything, getent: anything, grep: anything, head: anything, hostname: anything,
  id: anything, jq: anything, locale: anything, ls: anything, lsblk: anything, lscpu: anything,
  man: anything, math: anything, md5sum: anything, nl: anything, nproc: anything, od: anything,
  path: anything, pgrep: anything, printenv: anything, printf: anything, ps: anything, pwd: anything,
  readlink: anything, realpath: anything, rg: anything, seq: anything, sha256sum: anything, ss: anything,
  stat: anything, string: anything, tail: anything, test: anything, "[": anything, tldr: anything,
  tr: anything, tree: anything, true: anything, type: anything, uname: anything, uniq: anything,
  uptime: anything, wc: anything, whereis: anything, which: anything, whoami: anything, xxd: anything,
  abbr: (args) => args.length === 0 || ["--show", "--list", "-s", "-l"].includes(args[0]),
  brew: subcommands("list", "info", "search", "outdated", "deps", "leaves", "config"),
  docker: subcommands("ps", "images", "inspect", "version", "info", "logs"),
  fd: without("-x", "--exec", "-X", "--exec-batch"),
  find: without("-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprint0", "-fprintf", "-fls"),
  functions: without("-e", "--erase", "-c", "--copy"),
  git: gitReads,
  journalctl: without("--vacuum-size", "--vacuum-time", "--vacuum-files", "--rotate", "--flush"),
  mise: subcommands("ls", "list", "current", "where", "which", "doctor"),
  npm: subcommands("ls", "list", "view", "info", "outdated", "root", "prefix"),
  pacman: (args) => /^-Q/.test(args[0] ?? "") || /^-S[sil]+$/.test(args[0] ?? ""),
  sed: (args) => !args.some((arg) => /^-[^-]*i/.test(arg) || arg.startsWith("--in-place")),
  sort: without("-o", "--output"),
  systemctl: subcommands("status", "is-active", "is-enabled", "is-failed", "list-units", "list-unit-files", "show", "cat"),
};

function gitReads(args: string[]): boolean {
  const rest = [...args];
  // global options before the subcommand
  while (rest[0]?.startsWith("-")) {
    const option = rest.shift();
    if (option === "-C" || option === "-c") {
      rest.shift();
    }
  }
  const [sub, ...options] = rest;
  switch (sub) {
    case "status": case "log": case "diff": case "show": case "rev-parse": case "ls-files": case "ls-tree":
    case "describe": case "blame": case "shortlog": case "cat-file": case "grep": case "merge-base":
      return true;
    case "branch":
      return options.every((option) => ["--list", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--show-current", "--merged", "--no-merged", "--contains"].includes(option));
    case "tag":
      return options.length === 0 || options[0] === "-l" || options[0] === "--list";
    case "remote":
      return options.length === 0 || ["-v", "get-url", "show"].includes(options[0]);
    case "config":
      return ["--get", "--get-all", "--get-regexp", "--list", "-l"].includes(options[0]);
    case "stash": case "worktree":
      return options[0] === "list";
    default:
      return false;
  }
}

// Words that start a part of a command line without running anything of
// their own.
const LEADING = new Set(["and", "or", "not", "if", "while", "else", "time", "builtin", "command"]);
const HEADERS = new Set(["end", "begin", "for", "switch", "case", "else"]);

export function classify(command: string): Risk {
  for (const pattern of DANGER) {
    if (pattern.test(command)) {
      return "danger";
    }
  }
  let text = command.replace(/'(?:\\.|[^'\\])*'/g, "Q").replace(/"(?:\\.|[^"\\])*"/g, "Q");
  // redirections that only drop or merge output
  text = text.replace(/(\d*>>?|&>>?)\s*\/dev\/null/g, " ").replace(/\d*>&\d+/g, " ");
  if (/>/.test(text) || /(^|[^&])&($|[^&])/.test(text)) {
    return "write";
  }
  for (const part of text.split(/\$\(|[;|&()\n]/)) {
    const words = part.trim().split(/\s+/).filter((word) => word !== "");
    if (words[0] === "command" && ["-v", "-s", "-q", "--search", "--query"].includes(words[1])) {
      continue;
    }
    while (words.length > 0 && (LEADING.has(words[0]) || /^\w+=/.test(words[0]))) {
      words.shift();
    }
    if (words.length === 0 || HEADERS.has(words[0])) {
      continue;
    }
    const [name, ...args] = words;
    if (args.length === 1 && ["--version", "-V", "--help", "-h"].includes(args[0])) {
      continue;
    }
    const allowed = READ[name];
    if (!allowed || !allowed(args)) {
      return "write";
    }
  }
  return "read";
}
