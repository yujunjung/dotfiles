# shellcheck shell=bash
section --name interactive --comment '#' --description 'mise and broot' <<'EOF'
# may also be sourced by non-interactive tools, which keep the shims
if [[ -o interactive ]]; then
  eval "$(mise activate zsh)"
  [[ -f ~/.config/broot/launcher/bash/br ]] && source ~/.config/broot/launcher/bash/br
fi
EOF

section --name local --placeholder --description 'your own lines'
