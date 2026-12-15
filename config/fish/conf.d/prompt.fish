# Unstyled building blocks for fish_prompt: they report facts and leave colors,
# symbols and layout to the caller.
#
#   prompt_origin         "rex" in a Rex pane, "ssh" over SSH, else nothing
#   prompt_git_info       lines: branch, dirty (0/1), ahead, behind; nothing
#                         outside a repository. Loaded in the background; the
#                         prompt repaints when it arrives.
#   prompt_duration MS    a duration such as "1h 2m 3s"
#   prompt_after_command  true once a command has run in this shell
#
# Options: prompt_ignored_git_paths (repository roots without git info),
# prompt_git_fetch (true to fetch in the background).
#
# SPDX-FileCopyrightText: Jorge Bucaran
# SPDX-License-Identifier: MIT
# Derived from Hydro:
# https://github.com/jorgebucaran/hydro/blob/f130b55ee3eaf099eccf588e2a62e5447068d120/conf.d/hydro.fish
status is-interactive || exit

function prompt_origin
    if set --query REX_BLOCK
        echo rex
    else if set --query SSH_CONNECTION
        echo ssh
    end
end

function prompt_git_info
    string join \n -- $$_prompt_git
end

function prompt_duration --argument-names milliseconds
    set --local secs (math --scale=0 "$milliseconds / 1000 % 60")
    set --local mins (math --scale=0 "$milliseconds / 60000 % 60")
    set --local hours (math --scale=0 "$milliseconds / 3600000")
    set --local out

    test $hours -gt 0 && set --append out $hours"h"
    test $mins -gt 0 && set --append out $mins"m"
    test $secs -gt 0 && set --append out $secs"s"

    echo "$out"
end

function prompt_after_command
    set --query _prompt_after_command
end

function _prompt_postexec --on-event fish_postexec
    set --global _prompt_after_command
end

# universal, so that the background process can hand its result to this shell
set --global _prompt_git _prompt_git_$fish_pid

function $_prompt_git --on-variable $_prompt_git
    commandline --function repaint
end

# skip the git status outside repositories
function _prompt_check_repo --on-variable PWD --on-variable prompt_ignored_git_paths
    set --global _prompt_checked_repo
    set --local git_root (command git --no-optional-locks rev-parse --show-toplevel 2>/dev/null)

    if set --query git_root[1] && ! contains -- $git_root $prompt_ignored_git_paths
        set --erase _prompt_skip_git
    else
        set --global _prompt_skip_git
    end
end

function _prompt_load_git --on-event fish_prompt
    set --query _prompt_checked_repo || _prompt_check_repo

    command kill $_prompt_last_pid 2>/dev/null

    set --query _prompt_skip_git && set $_prompt_git && return

    fish --private --command "
        set branch (
            command git branch --show-current 2>/dev/null ||
            command git describe --tags --exact-match HEAD 2>/dev/null ||
            command git rev-parse --short HEAD 2>/dev/null |
                string replace --regex -- '(.+)' '@\$1'
        )

        # show the branch first; the previous result stays while this one loads
        test -z \"\$$_prompt_git\" && set --universal $_prompt_git \"\$branch\"

        set dirty 0
        command git diff-index --quiet HEAD 2>/dev/null
        test \$status -eq 1 ||
            count (command git ls-files --others --exclude-standard (command git rev-parse --show-toplevel)) >/dev/null && set dirty 1

        for fetch in $prompt_git_fetch false
            command git rev-list --count --left-right @{upstream}...@ 2>/dev/null |
                read behind ahead

            set --universal $_prompt_git \"\$branch\" \$dirty \"\$ahead\" \"\$behind\"

            test \$fetch = true && command git fetch --no-tags 2>/dev/null
        end
    " &

    set --global _prompt_last_pid $last_pid
end

function _prompt_exit --on-event fish_exit
    set --erase $_prompt_git
end
