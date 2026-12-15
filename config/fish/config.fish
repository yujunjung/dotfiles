# homebrew (macOS)
if test -x /opt/homebrew/bin/brew
    set -x HOMEBREW_NO_ANALYTICS 1
    /opt/homebrew/bin/brew shellenv fish | source
end

# Omarchy exports its environment from bash startup files, which fish does not
# read, and its commands rely on it (OMARCHY_PATH). Take it from there.
if test -r /usr/share/omarchy/default/bash/envs
    and begin
        status is-interactive; or not set -q OMARCHY_PATH
    end
    for line in (bash -c '
        . /usr/share/omarchy/default/bash/envs >/dev/null 2>&1
        for name in OMARCHY_PATH PATH EDITOR SUDO_EDITOR BROWSER BAT_THEME MANROFFOPT MANPAGER ROCM_PATH; do
            [ -z "${!name-}" ] || printf "%s=%s\n" "$name" "${!name}"
        done')
        set -l pair (string split -m 1 = -- $line)
        if test $pair[1] = PATH
            set -gx PATH (string split : -- $pair[2])
        else
            set -gx $pair[1] $pair[2]
        end
    end
end

fish_add_path --global --path --move $HOME/.local/bin
fish_add_path --global --path --move $HOME/dotfiles/bin

# mise: full activation when interactive, shims otherwise
if status is-interactive
    mise activate fish | source
else
    mise activate fish --shims | source
end

# Omarchy command wrappers (e.g. claude)
if test -d $HOME/.local/state/omarchy/agent-accounts/bin
    fish_add_path --global --path --move $HOME/.local/state/omarchy/agent-accounts/bin
end

if status is-interactive
    set -g fish_greeting ''
    set -g fish_key_bindings fish_vi_key_bindings

    source $__fish_config_dir/aliases.fish

    set -gx FZF_DEFAULT_OPTS '--reverse --height 40% --border=none'

    zoxide init fish | source
end


