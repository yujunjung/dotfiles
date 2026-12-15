import { execFileSync } from "node:child_process";
import { closeSync, openSync, readSync } from "node:fs";
import { basename, join } from "node:path";
import type { HunkExtensionAPI } from "hunkdiff/extension";

// hunk picks a language from the file name, so a script without an extension
// gets none. This takes it from the shebang instead.
const LANGUAGES: Record<string, string> = {
  bash: "bash",
  sh: "bash",
  zsh: "bash",
  fish: "fish",
  python: "python",
  node: "javascript",
  bun: "typescript",
  deno: "typescript",
  ruby: "ruby",
  perl: "perl",
  lua: "lua",
};

function shebangLanguage(path: string): string | undefined {
  const buffer = Buffer.alloc(128);
  const file = openSync(path, "r");
  let length: number;
  try {
    length = readSync(file, buffer, 0, buffer.length, 0);
  } finally {
    closeSync(file);
  }
  const first = buffer.toString("utf8", 0, length).split("\n")[0];
  if (!first.startsWith("#!")) {
    return undefined;
  }
  // "#!/usr/bin/env -S python3 -u": the interpreter is the first word that
  // is not env and not an option
  const words = first.slice(2).trim().split(/\s+/);
  for (const word of words) {
    const name = basename(word).replace(/[0-9.]+$/, "");
    if (name === "env" || word.startsWith("-")) {
      continue;
    }
    return LANGUAGES[name];
  }
  return undefined;
}

// Registrations must run while the extension loads, so this looks at the files
// of the repository that hunk starts in, not at the ones a later reload adds.
export default function (hunk: HunkExtensionAPI) {
  let root: string;
  let listing: string;
  try {
    root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
    listing = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
    });
  } catch {
    return;
  }
  for (const path of listing.split("\0")) {
    if (!path || basename(path).includes(".")) {
      continue;
    }
    let language: string | undefined;
    try {
      language = shebangLanguage(join(root, path));
    } catch {
      continue;
    }
    if (language) {
      hunk.registerFileLanguage({ kind: "filename", value: basename(path) }, language);
    }
  }
}
