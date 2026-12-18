# Layout and style, after Pure. The data comes from ../conf.d/prompt.fish.
# With fish_transient_prompt, what stays in the scrollback is the symbol
# alone.
function fish_prompt
    set --local last_status $pipestatus # before anything else changes it

    set --local normal (set_color normal)
    set --local muted (set_color brblack)
    set --local error (set_color red)

    # first line: directory, host, git

    # the full path, abbreviated when it would take over half the line
    set --local dir (fish_prompt_pwd_dir_length=0 prompt_pwd)
    if test (string length -- $dir) -gt (math --scale=0 "$COLUMNS / 2")
        set dir (fish_prompt_pwd_dir_length=1 prompt_pwd)
    end
    set --local line (set_color blue)$dir

    set --local origin (prompt_origin)
    if test -n "$origin"
        set --append line $muted"$origin://$USER@"(prompt_hostname)
    end

    set --local git (prompt_git_info)
    if set --query git[1]
        set --local dirty
        test "$git[2]" = 1 && set dirty "*"
        set --append line $muted$git[1]$dirty

        set --local upstream
        test "$git[3]" -gt 0 2>/dev/null && set --append upstream "$git[3] ahead"
        test "$git[4]" -gt 0 2>/dev/null && set --append upstream "$git[4] behind"
        set --query upstream[1] && set --append line (set_color cyan)"$upstream"
    end

    # a blank line between a command and the next prompt
    prompt_after_command && echo

    if not contains -- --final-rendering $argv
        echo -s (string join " " -- $line) $normal

        # second line: virtualenv and prompt symbol

        if test -n "$VIRTUAL_ENV_PROMPT"
            echo -n -s $muted "$VIRTUAL_ENV_PROMPT "
        else if test -n "$VIRTUAL_ENV"
            echo -n -s $muted (path basename $VIRTUAL_ENV) " "
        end
    end

    # ">" turns into "<" outside vi insert mode, and red after a failure
    set --local symbol ">"
    if test "$fish_key_bindings" != fish_default_key_bindings && test "$fish_bind_mode" != insert
        set symbol "<"
    end
    set --local color (set_color magenta)
    test $last_status[-1] -ne 0 && set color $error

    echo -n -s $color $symbol $normal " "
end

# How the last command went, under its output, as the prompt that follows
# keeps only its symbol in the scrollback: how long it took, from 5 seconds,
# and its exit code, unless 0.
function _prompt_report --on-event fish_postexec
    set --local last_status $pipestatus # before anything else changes it
    # a comment runs nothing and leaves the status of the command before it
    string match --quiet --regex '^\s*#' -- $argv[1] && return
    set --local report
    if test "$CMD_DURATION" -ge 5000
        set --append report (set_color yellow)(prompt_duration $CMD_DURATION)
    end
    if test $last_status[-1] -ne 0
        set --append report (set_color red)"exited "(string join "|" $last_status)
    end
    set --query report[1] && echo -s (string join " " -- $report) (set_color normal)
end
