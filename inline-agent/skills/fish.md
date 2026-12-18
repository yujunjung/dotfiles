# fish: the syntax that differs from bash

Variables
- set name value; set -x name value exports; set -l is local, -g global.
  VAR=value cmd sets it for one command only. No name=value on its own.
- Every variable is a list: $files[1], $files[-1], $files[2..3], count $files.
  No word splitting: $var is never split on spaces.
- {$name}suffix, not ${name}suffix. No ${#var}: string length -- $var.
- $status and $pipestatus hold exit codes; $argv the arguments.

Command substitution
- (command) or $(command). It splits on newlines only; string split for more.
- No backticks, no $((...)): math '1 + 2'. No <(command): (command | psub).
- No heredocs: printf '%s\n' line1 line2 | command.

Control flow, all closed with end
- if test -f x; ...; else if ...; else; ...; end
- for f in *.txt; ...; end; while read -l line; ...; end
- switch $x; case 'a*'; ...; case '*'; ...; end
- function name; ...; end, with $argv. No name() { }.
- and, or, not, &&, ||. test or [ ], no [[ ]].

Strings and paths, with no sed or awk needed
- string match -r, string replace -r, string split, string join, string sub,
  string trim, string upper, string length, string repeat.
- path basename, path dirname, path extension, path change-extension,
  path filter -f.

Other
- Quotes: single quotes keep everything but \' and \\; double quotes expand
  variables but not commands, unless $(command).
- A glob that matches nothing is an error, except in for, set and count.
- **/ matches recursively. type -q and command -q test for commands.
- Redirection: >, >>, 2>&1, &>, 2>/dev/null as in bash; >? fails when the file exists.
