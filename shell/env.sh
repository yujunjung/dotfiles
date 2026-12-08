# Environment shared by bash and zsh. Safe to source more than once.
# shellcheck shell=bash

if [ -n "${ZSH_VERSION-}" ]; then _shell=zsh; else _shell=bash; fi

if [ -x /opt/homebrew/bin/brew ]; then
  eval "$(/opt/homebrew/bin/brew shellenv "$_shell")"
fi

# move a directory to the front of PATH
_path_prepend() {
  local p=":$PATH:"
  p=${p//":$1:"/:}
  p=${p#:}
  PATH="$1:${p%:}"
}
_path_prepend "$HOME/.local/bin"
_path_prepend "$HOME/dotfiles/bin"

# interactive shells run 'mise activate' from their rc file instead
case $- in
  *i*) ;;
  *) _path_prepend "$HOME/.local/share/mise/shims" ;;
esac

export PATH
unset -f _path_prepend
unset _shell
