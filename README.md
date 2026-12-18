# dotfiles

## Setup

On a new macOS or Arch Linux machine:

```bash
git clone https://github.com/yujunjung/dotfiles.git ~/dotfiles
cd ~/dotfiles && ./install.sh
```

Files that are in the way are moved to `~/.dotfiles-backup/`.

To make fish the default shell (asks for your password):

```bash
~/dotfiles/bin/setup-fish
```
