#!/usr/bin/env bash
# Sets up a new machine: clones this repo to ~/dotfiles and runs install.sh.
# Meant to be piped into bash; see README.md.

set -euo pipefail

# everything runs from main so that bash has read the whole script before any
# command gets a chance to consume stdin
main() {
  local repo=${DOTFILES_REPO:-yujunjung/dotfiles}
  local url="https://github.com/$repo.git"
  local dir="$HOME/dotfiles" # shell/env.sh and config.fish expect this path

  if [ "$(id -u)" -eq 0 ]; then
    echo "Run as your normal user, not root." >&2
    exit 1
  fi

  # stdin is the script itself, so prompts have to read from the terminal
  if (exec </dev/tty) 2>/dev/null; then
    exec </dev/tty
  fi

  if [ ! -d "$dir/.git" ]; then
    ensure_git
    git clone "$url" "$dir"
  fi

  "$dir/install.sh"
  echo "--- Done. Run $dir/bin/setup-fish to make fish the default shell."
}

ensure_git() {
  case "$(uname -s)" in
    Darwin)
      # /usr/bin/git is only a stub until the Command Line Tools are installed
      if ! xcode-select -p >/dev/null 2>&1; then
        xcode-select --install
        echo "Re-run this command once the Command Line Tools are installed."
        exit 0
      fi
      ;;
    Linux)
      command -v git >/dev/null 2>&1 || sudo pacman -Syu --needed git
      ;;
  esac
}

# exit on the same line: stdin may now be the terminal, and bash must not go on
# reading the "script" from it
main "$@"; exit
