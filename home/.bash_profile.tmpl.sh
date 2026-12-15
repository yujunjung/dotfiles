# shellcheck shell=bash disable=SC2016 # regexes, not expansions
section --name stock-header --description 'Arch header' \
  --erase --match '^#\n# ~/\.bash_profile\n#$'

section --name bashrc --comment '#' --description 'login bash reads .bashrc' \
  --match '^\[\[ -f ~/\.bashrc \]\] && \. ~/\.bashrc$' <<'EOF'
. "$HOME/.bashrc"
EOF

section --name local --placeholder --description 'your own lines'
