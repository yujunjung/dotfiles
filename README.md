# dotfiles

## Setup

On a new macOS or Arch Linux machine:

```bash
curl -fsSL https://raw.githubusercontent.com/yujunjung/dotfiles/main/bootstrap.sh | bash
```

Files that are in the way are moved to `~/.dotfiles-backup/`.

From an existing clone at `~/dotfiles`, run `./install.sh` instead.

To make fish the default shell (asks for your password):

```bash
~/dotfiles/bin/setup-fish
```
