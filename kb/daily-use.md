# Daily use

Config files in `$HOME` are symlinks into this repo, so edits take effect
immediately. Run `chezmoi apply` only after adding, removing or renaming a
link, or editing a template (or after pulling such a change). If
`home/.chezmoi.toml.tmpl` changed, run `chezmoi init` first.

To manage a new file, move it into the repo and add a matching
`symlink_*.tmpl` under `home/` containing its repo path, for example
`home/dot_config/fish/functions/symlink_foo.fish.tmpl`:

```
{{ .chezmoi.workingTree }}/fish/functions/foo.fish
```

`nvim/` and `ghostty/` are linked as whole directories, so new files there
need nothing extra.
