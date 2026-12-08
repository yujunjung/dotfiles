# Shell environment

fish, zsh and bash all load Homebrew (on macOS), `~/.local/bin`, `~/dotfiles/bin` and
mise. Interactive shells use `mise activate`; non-interactive shells use mise
shims. zsh and bash share `shell/env.sh`. The repo is expected at
`~/dotfiles`.

A non-interactive, non-login bash reads no startup file and only inherits the
environment of its parent.
