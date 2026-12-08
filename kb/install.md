# Install

`bootstrap.sh` clones the repo to `~/dotfiles` and runs `install.sh`, which
installs the packages and applies the config with chezmoi.

| | macOS | Arch Linux |
| --- | --- | --- |
| Packages | `Brewfile` (installs Homebrew if missing) | `pacman.txt`, and `aur.txt` with `yay` (installs `yay` if missing) |

- On plain Arch this runs `pacman -Syu`, which upgrades the whole system.
- Existing files that would be replaced are moved to `~/.dotfiles-backup/`.
- node, python, `agent-desktop` and `tuicr` come from `mise/config.toml`.
- The git identity comes from the account `gh` is logged in to (`install.sh`
  runs `gh auth login` if needed), with the GitHub noreply address. Without a
  login, chezmoi asks for a name and email.

## Omarchy

- Packages are installed without upgrading the system. If one fails to
  download, run `omarchy update` first.
- Omarchy's Ghostty config stays; only the cursor shader is added to it.
- `~/.bashrc` still loads Omarchy's shell defaults.
- The Neovim config here replaces Omarchy's.
