# shellcheck shell=bash
section --name env --comment '#' --description 'PATH for every zsh' <<'EOF'
. "$HOME/.config/shell/env.sh"
EOF

section --name local --placeholder --description 'your own lines'
