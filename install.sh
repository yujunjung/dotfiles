#!/usr/bin/env bash
# Sets up this machine, macOS or Arch Linux: installs missing packages, logs in
# to GitHub, runs migrations, links and sets up. Run it in the repo; safe to
# re-run.

set -euo pipefail

if [ ! -x install.sh ]; then
  echo "install.sh: run it in the dotfiles repo, as ./install.sh" >&2
  exit 2
fi
export PATH="$PWD/bin:$PATH"

# package names from a list file, without comments
packages() { sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$1"; }

install_macos() {
  if ! command -v brew >/dev/null 2>&1 && [ ! -x /opt/homebrew/bin/brew ]; then
    curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh | bash
  fi
  if [ -x /opt/homebrew/bin/brew ]; then
    eval "$(/opt/homebrew/bin/brew shellenv bash)"
  fi

  if brew bundle check --no-upgrade --file=packages/Brewfile >/dev/null 2>&1; then return; fi
  # keep going on failure (e.g. not signed in to the App Store) so that the
  # config still gets set up
  brew bundle install --no-upgrade --file=packages/Brewfile ||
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
  local missing
  # only what is missing, so that a run with nothing to install needs no sudo
  # shellcheck disable=SC2046
  missing=$(pacman -T $(packages packages/pacman.txt)) || true
  if [ -n "$missing" ]; then
    # Arch does not support partial upgrades, so plain Arch upgrades the whole
    # system. Omarchy upgrades through 'omarchy update', which takes a snapshot
    # and runs migrations, so only install against its current package
    # database there.
    local sync=-Syu
    if command -v omarchy-update >/dev/null 2>&1; then sync=-S; fi
    # shellcheck disable=SC2086
    sudo pacman "$sync" --needed $missing
  fi

  # shellcheck disable=SC2046
  missing=$(pacman -T $(packages packages/aur.txt)) || true
  if [ -n "$missing" ]; then
    command -v yay >/dev/null 2>&1 || install_yay
    # shellcheck disable=SC2086
    yay -S --needed $missing ||
      echo "--- Some AUR packages failed; fix them and re-run this script."
  fi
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

# the git identity comes from the logged-in GitHub account
gh auth status --hostname github.com >/dev/null 2>&1 ||
  gh auth login --hostname github.com --git-protocol https --web ||
  echo "--- Not logged in to GitHub; there will be no git identity."

dotfiles-migrate
dotfiles-link
dotfiles-setup
