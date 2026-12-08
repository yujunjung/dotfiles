# homebrew (macOS)
if test -x /opt/homebrew/bin/brew
    set -x HOMEBREW_NO_ANALYTICS 1
    /opt/homebrew/bin/brew shellenv fish | source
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

    source $__fish_config_dir/abbrs.fish

    # prompt
    set -g pure_symbol_prompt '>'
    set -g  pure_symbol_reverse_prompt '<'
    set -g pure_symbol_ssh_prefix '@'
    set -g pure_show_exit_status true
    set -g async_prompt_functions _pure_prompt_git
    
    set -gx FZF_DEFAULT_OPTS '--reverse --height 40% --border=none'

    alias python python3
    zoxide init fish | source
end


