# These aren't universal variables here (checked: nothing shows up in
# fish_variables) — they're just redeclared every time this file is
# sourced. That means a short name (e.g. "st", "co") can be reused
# under different --command scopes without conflict, since each
# scope is a separate abbreviation.

# alias: a stand-in whose details need not be seen each time.
# abbr: a shortcut, so that the real command shows and lands in the history.
alias python python3
abbr -a -- c clear

# SPDX-SnippetBegin
# SPDX-SnippetCopyrightText: David Heinemeier Hansson
# SPDX-License-Identifier: MIT
# eza, ff and git commit shortcuts, after Omarchy's:
# https://github.com/omacom/omarchy/blob/quattro/default/bash/aliases
if command -q eza
    alias ls 'eza -lh --group-directories-first --icons=auto'
    abbr -a -- lt 'ls --tree --level=2 --git'
    abbr -a -- lta 'ls --tree --level=2 --git -a'
end
abbr -a -- lsa 'ls -a'
abbr -a -- l 'ls -la'
abbr -a -- ll 'ls -la'

alias ff "fzf --preview 'bat --style=numbers --color=always {}'"
abbr -a -- gcm 'git commit -m'
abbr -a -- gcam 'git commit -a -m'
abbr -a -- gcad 'git commit -a --amend'
# SPDX-SnippetEnd
abbr -a -- v nvim
abbr -a -- vi nvim
abbr -a -- h history
abbr -a -- ln 'ln -s'
abbr -a -- rf 'rm -rf'
abbr -a -- g git
abbr -a -- pn pnpm
abbr -a -- px pnpx
abbr -a dev 'pnpm run dev'
abbr -a build 'pnpm build'

if test (uname) = Darwin
    abbr -a -- o open
    abbr -a chrome 'open -a "Google Chrome"'
else
    abbr -a -- o xdg-open
end

abbr -a -- co code

abbr -a -- gco 'git checkout'

abbr -a --command git -- co checkout
abbr -a --command git -- st 'status -sb'

abbr -a --command pnpm -- a add
