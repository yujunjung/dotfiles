# shellcheck shell=bash
section --name env --comment '#' --description 'PATH for login zsh' <<'EOF'
# /etc/zprofile (path_helper) reorders PATH after .zshenv
. "$HOME/.config/shell/env.sh"
EOF

section --name local --placeholder --description 'your own lines'
