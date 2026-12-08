# These aren't universal variables here (checked: nothing shows up in
# fish_variables) — they're just redeclared every time this file is
# sourced. That means a short name (e.g. "st", "co") can be reused
# under different --command scopes without conflict, since each
# scope is a separate abbreviation.

abbr -a -- c clear
abbr -a -- l 'ls -la'
abbr -a -- ll 'ls -la'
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
