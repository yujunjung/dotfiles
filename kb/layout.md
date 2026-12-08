# Layout

- `bash/`, `zsh/`, `shell/` — bash and zsh startup files and their shared
  environment.
- `claude/` — global [Claude Code](https://claude.com/claude-code) settings,
  instructions and status line. The rest of `~/.claude` (credentials, history, sessions,
  skills installed by other tools) stays out of the repo. Tools that add hooks
  may replace the `settings.json` symlink with a regular file; `chezmoi status`
  shows when that happens.
- `fish/` — fish shell config, abbreviations, functions and the plugin list
  for [fisher](https://github.com/jorgebucaran/fisher).
- `ghostty/` — Ghostty terminal config and shaders.
- `git/gitconfig` — shared git config, linked to `~/.gitconfig.shared`.
  `~/.gitconfig` is generated from `home/dot_gitconfig.tmpl`: it includes the
  shared file and sets the identity stored in `~/.config/chezmoi/chezmoi.toml`, with `gh` as the
  GitHub credential helper.
  `git config --global` writes to the generated file, so move settings you want
  to keep into the template or the shared file.
- `git/gitignore_global` — global gitignore.
- `mise/config.toml` — global [mise](https://mise.jdx.dev) runtimes, settings
  and environment variables.
- Agent skills are declared under `[skills]` in `mise/config.toml` (add one with
  `mise skills add -g`); `mise install` links them into `~/.claude/skills`.
- `tuicr/config.toml` — [tuicr](https://github.com/agavra/tuicr) code review TUI.
- `bin/review-pane` — Claude Code `Stop` hook that keeps a tuicr pane open in Rex
  while the repo has uncommitted or unpushed changes.
- `bin/setup-fish` — makes fish the default login shell.
- `nvim/` — Neovim config.
- `home/` — chezmoi source (see `.chezmoiroot`): symlink definitions, the
  `~/.gitconfig` template and the `run_onchange_after_*` scripts for fisher and `mise install`.
- `kb/` — notes about this repo.
