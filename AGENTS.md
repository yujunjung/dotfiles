# Notes for agents

- `README.md` holds setup instructions only. Put other documentation in `kb/`.
- This repo is public. Write anything that must not be uploaded to a
  `*.local.md` file (for example `kb/homelab.local.md`), which git ignores.
- `config/` folders are linked into `~/.config`. `fish/` and `ghostty/` have a
  `.gitignore` that ignores everything else; allow a new top-level entry there.
- `home/<path>.tmpl.sh` declares `~/<path>` (see `kb/templates.md`). After
  changing one, add a migration that runs `dotfiles-apply <path>`.
- In `config/fish/aliases.fish`, use `abbr` for shortcuts, so that the real
  command shows and lands in the history, and `alias` for stand-ins whose
  details need not be seen (`ls` as `eza`).
- Mark borrowed code with SPDX headers and a link to the source, not with
  separate license files.
