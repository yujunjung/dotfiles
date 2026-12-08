#!/usr/bin/env bash
# Installs packages and links the config files on macOS or Arch Linux.
# Safe to re-run.

set -euo pipefail

DOTFILES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# package names from a list file, without comments
packages() { sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$1"; }

install_macos() {
  if ! command -v brew >/dev/null 2>&1 && [ ! -x /opt/homebrew/bin/brew ]; then
    curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh | bash
  fi
  if [ -x /opt/homebrew/bin/brew ]; then
    eval "$(/opt/homebrew/bin/brew shellenv bash)"
  fi

  # keep going on failure (e.g. not signed in to the App Store) so that the
  # config files still get linked
  brew bundle install --no-upgrade --file="$DOTFILES_DIR/Brewfile" ||
    echo "--- Some Brewfile entries failed; fix them and re-run this script."
}

install_yay() {
  local tmp
  tmp=$(mktemp -d)
  git clone --depth 1 https://aur.archlinux.org/yay-bin.git "$tmp/yay-bin"
  (cd "$tmp/yay-bin" && makepkg -si)
  rm -rf "$tmp"
}

install_arch() {
  # Arch does not support partial upgrades, so plain Arch upgrades the whole
  # system. Omarchy upgrades through 'omarchy update', which takes a snapshot and
  # runs migrations, so only install against its current package database there.
  local sync=-Syu
  if command -v omarchy-update >/dev/null 2>&1; then sync=-S; fi
  # shellcheck disable=SC2046
  sudo pacman "$sync" --needed $(packages "$DOTFILES_DIR/pacman.txt")

  command -v yay >/dev/null 2>&1 || install_yay
  # shellcheck disable=SC2046
  yay -S --needed $(packages "$DOTFILES_DIR/aur.txt") ||
    echo "--- Some AUR packages failed; fix them and re-run this script."
}

# chezmoi replaces existing files and directories without asking, so move
# anything that differs from what it is about to write out of the way first
backup_existing() {
  local backup target dest
  backup="$HOME/.dotfiles-backup/$(date +%Y%m%d-%H%M%S)"
  chezmoi managed --include=files,symlinks --path-style=absolute |
    while IFS= read -r target; do
      # skip links, files that do not exist and files that are up to date
      if [ -L "$target" ] || [ ! -e "$target" ]; then continue; fi
      if chezmoi verify "$target" >/dev/null 2>&1; then continue; fi
      dest="$backup/${target#"$HOME"/}"
      mkdir -p "$(dirname "$dest")"
      mv "$target" "$dest"
      echo "--- Backed up $target to $dest"
    done
}

case "$(uname -s)" in
  Darwin) install_macos ;;
  Linux)
    if ! command -v pacman >/dev/null 2>&1; then
      echo "Only Arch Linux is supported." >&2
      exit 1
    fi
    install_arch
    ;;
  *)
    echo "Unsupported OS: $(uname -s)" >&2
    exit 1
    ;;
esac

# chezmoi takes the git identity from the logged-in GitHub account
gh auth status --hostname github.com >/dev/null 2>&1 ||
  gh auth login --hostname github.com --git-protocol https --web ||
  echo "--- Not logged in to GitHub; chezmoi will ask for your git identity."

chezmoi init --source "$DOTFILES_DIR"
backup_existing
chezmoi apply
