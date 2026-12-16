# fish calls this after every change of fish_key_bindings, which erases
# bindings made anywhere else.
function fish_user_key_bindings
    for mode in default insert
        bind -M $mode enter _inline_agent_enter
        bind -M $mode ctrl-c _inline_agent_cancel
        bind -M $mode ctrl-o _inline_agent_open
        bind -M $mode up '_inline_agent_pick -1 || up-or-search'
        bind -M $mode down '_inline_agent_pick 1 || down-or-search'
    end
    bind -M insert '#' _inline_agent_hash
    bind -M insert backspace _inline_agent_backspace
end
