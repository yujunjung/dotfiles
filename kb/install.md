# Install

`install.sh` installs only missing packages, so running it again after a pull
asks for a password only when there are some.

- On plain Arch it runs `pacman -Syu`, which upgrades the whole system.
- Whatever is replaced is moved to `~/.dotfiles-backup/`.

## Omarchy

- Packages are installed without upgrading the system. If one fails to
  download, run `omarchy update` first.
- Omarchy's Ghostty config stays; only the cursor shader is added to it.
- The Neovim and git configs here replace Omarchy's.
