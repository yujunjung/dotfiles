# dotfiles

Personal configuration for a modern CLI development environment (fish + ghostty).

Managed with [chezmoi](https://www.chezmoi.io).

## Setup

Supports macOS and Arch Linux. On a new machine:

```bash
curl -fsSL https://raw.githubusercontent.com/yujunjung/dotfiles/main/bootstrap.sh | bash
```

`bootstrap.sh` clones the repo to `~/dotfiles` and runs `install.sh`, which can
also be run directly from a clone.

`install.sh` installs the packages, then applies the config with chezmoi:

| | macOS | Arch Linux |
| --- | --- | --- |
| Packages | `Brewfile` (installs Homebrew if missing) | `pacman.txt`, and `aur.txt` with `yay` (installs `yay` if missing) |

On plain Arch this runs `pacman -Syu`, which upgrades the whole system. Existing
files that would be replaced by a symlink are moved to `~/.dotfiles-backup/`.
node, python and `agent-desktop` come from `mise/config.toml`.

On [Omarchy](https://omarchy.org):

- Packages are installed without upgrading the system. If one fails to
  download, run `omarchy update` first.
- Omarchy's Ghostty config stays; only the cursor shader is added to it.
- `~/.bashrc` still loads Omarchy's shell defaults.
- The Neovim config here replaces Omarchy's.

To make fish the default shell (asks for your password):

```bash
bin/setup-fish
```

## Daily use

Config files in `$HOME` are symlinks into this repo, so edits take effect
immediately. Run `chezmoi apply` only after adding, removing or renaming a
link (or after pulling such a change).

To manage a new file, move it into the repo and add a matching
`symlink_*.tmpl` under `home/` containing its repo path, for example
`home/dot_config/fish/functions/symlink_foo.fish.tmpl`:

```
{{ .chezmoi.workingTree }}/fish/functions/foo.fish
```

`nvim/` and `ghostty/` are linked as whole directories, so new files there
need nothing extra.

## Shell environment

fish, zsh and bash all load Homebrew (on macOS), `~/.local/bin`, `~/dotfiles/bin` and
mise. Interactive shells use `mise activate`; non-interactive shells use mise
shims. zsh and bash share `shell/env.sh`. The repo is expected at
`~/dotfiles`.

A non-interactive, non-login bash reads no startup file and only inherits the
environment of its parent.

## Layout

- `bash/`, `zsh/`, `shell/` — bash and zsh startup files and their shared
  environment.
- `claude/` — global [Claude Code](https://claude.com/claude-code) settings and
  instructions. The rest of `~/.claude` (credentials, history, sessions,
  skills installed by other tools) stays out of the repo. Tools that add hooks
  may replace the `settings.json` symlink with a regular file; `chezmoi status`
  shows when that happens.
- `fish/` — fish shell config, abbreviations, functions and the plugin list
  for [fisher](https://github.com/jorgebucaran/fisher).
- `ghostty/` — Ghostty terminal config and shaders.
- `git/gitconfig` — global git config. Excludes machine-specific entries
  (e.g. credential helpers) and pulls in identity from `~/.gitconfig_local`,
  which is never committed. Create it per machine:
  ```
  [user]
  	name  = Your Name
  	email = you@example.com
  ```
- `git/gitignore_global` — global gitignore.
- `mise/config.toml` — global [mise](https://mise.jdx.dev) runtimes, settings
  and environment variables.
- `bin/setup-fish` — makes fish the default login shell.
- `nvim/` — Neovim config.
- `home/` — chezmoi source (see `.chezmoiroot`): symlink definitions and the
  `run_onchange_after_*` scripts for fisher and `mise install`.
