# Daily use

`config/` folders and `claude/` items are linked into `~/.config` and `~/.claude`
by `dotfiles-link`, so edits take effect at once. After a change from another
machine, run `dotfiles-update`: it pulls, runs migrations, links and sets up.

## Migrations

A migration is `migrations/<unix time>.sh`. It runs once per machine, must also
be harmless on a new one, and can exit 75 to stay pending. For example:

```bash
echo "Apply the new zsh startup file"
dotfiles-apply .zshrc
```
