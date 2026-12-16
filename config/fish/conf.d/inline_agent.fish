# The inline agent: a conversation with pi in comments on the command line.
#
# A comment is a request: "# list the largest files" and Enter. fish runs the
# line, which does nothing, so that it stays in the scrollback with the answer
# below it. When the agent answers in text, the next command line continues
# the conversation; when it proposes a command, the command lands there for
# review. A comment after a suggested command that has not run yet
# ("find . -mtime -1 # only python") refines it. # on an empty command line
# starts a comment.
#
# An empty comment, Backspace over the # or Ctrl-C leaves the conversation,
# and the next comment takes it up again. It ends with a second Ctrl-C, with
# a command other than the one it proposed, or with agent new, and the
# prompt tells how to resume it.
#
# When the agent asks, type the answer, or pick an option with Up, Down or a
# number, and press Enter. It runs a command only when you answer y (this
# one) or a (all in this conversation); e puts the command on the command
# line instead. Ctrl-C cancels; Ctrl-O opens the conversation in pi.
#
# The engine, bin/inline-agent.ts, runs in the background, one per shell,
# and writes its state to a file as it works. pi keeps the conversations.
# After fish-ai: https://github.com/Realiserad/fish-ai
status is-interactive || exit

set --local tmp $TMPDIR
test -n "$tmp" || set tmp /tmp
set --global _inline_agent_dir (string trim --right --chars / -- $tmp)/inline-agent.$fish_pid
set --global _inline_agent_request_id 0
set --global _inline_agent_sessions (string trim --right --chars / -- $XDG_STATE_HOME)/inline-agent/sessions
test -n "$XDG_STATE_HOME" || set _inline_agent_sessions ~/.local/state/inline-agent/sessions
# How long a second Ctrl-C ends the conversation: two to three seconds, as
# date counts whole seconds.
set --global _inline_agent_quit_seconds 3

# The prompt keeps its last form in the scrollback, where the resume hint
# shows once the conversation ends.
set --global fish_transient_prompt 1

# Whether the command line is a comment to the agent, for the prompt.
function inline_agent_chatting
    set --query _inline_agent_chat
end

# The line the prompt shows before its own: how to end the conversation
# while a first Ctrl-C has paused it, and how to resume it once it ended.
# Succeeds when that line is the whole prompt, as for a line that Ctrl-C
# cleared.
function inline_agent_prompt_note
    set --local muted (set_color brblack)
    set --local normal (set_color normal)
    if not contains -- --final-rendering $argv
        _inline_agent_quitting && echo -s $muted '  Ctrl-C again ends the conversation' $normal
        return 1
    end
    set --query _inline_agent_note || return 1
    set --local note $_inline_agent_note
    set --erase _inline_agent_note
    if test "$note[2]" = alone
        echo -n -s $muted $note[1] $normal
        return 0
    end
    echo -s $muted $note[1] $normal
    return 1
end

# agent [-n] [REQUEST...]
# agent resume [ID] | open | new | help
#
# Asks the inline agent from a command, as a comment would, and follows up
# the conversation, if there is one, or starts one with -n. Without a
# request, the next command line continues the conversation.
#
# A single word is a subcommand; agent -- WORD asks it instead:
#   resume [ID]  takes up a conversation that ended, the last one here
#                without an ID; any shell can take up any conversation
#   open         opens the conversation in pi
#   new          ends the conversation
function agent --description 'Ask the inline agent'
    set --local asked_literally false
    contains -- -- $argv && set asked_literally true
    argparse --stop-nonopt n/new h/help -- $argv || return 2

    if set --query _flag_help
        _inline_agent_usage
        return
    end
    if test "$argv[1]" = resume && not $asked_literally && test (count $argv) -le 2
        set --local file (_inline_agent_find_session $argv[2]) || return
        _inline_agent_end
        set --global _inline_agent_session $file
        set --global _inline_agent_live
        _inline_agent_chat on
        commandline --replace '# '
        return
    end
    if test (count $argv) -eq 1 && not $asked_literally
        switch $argv[1]
            case open
                if not set --query _inline_agent_session
                    echo 'inline agent: no conversation yet' >&2
                    return 1
                end
                pi --session $_inline_agent_session
                return
            case new
                _inline_agent_chat off
                _inline_agent_end
                return
            case help
                _inline_agent_usage
                return
        end
    end

    set --query _flag_new && _inline_agent_end
    if not set --query argv[1]
        _inline_agent_chat on
        commandline --replace '# '
        return
    end
    _inline_agent_converse command "$argv"
    _inline_agent_follow_up
    switch $_inline_agent_result
        case cancelled
            return 130
        case error
            return 1
    end
end

function _inline_agent_usage
    echo 'usage: agent [-n] [REQUEST...]
       agent resume [ID] | open | new | help'
end

# The session file of a conversation: the one whose name holds ID, or the
# last one in this directory.
function _inline_agent_find_session --argument-names id
    set --local files (command ls -t $_inline_agent_sessions/*.jsonl 2>/dev/null)
    if test -n "$id"
        set --local found (string match -- "*$id*.jsonl" $files)
        if test (count $found) -eq 1
            echo $found
            return
        end
        test (count $found) -eq 0 && echo "inline agent: no conversation $id" >&2
        test (count $found) -gt 1 && echo "inline agent: $id names more than one conversation" >&2
        return 1
    end
    set --local cwd (string escape --style=regex -- $PWD)
    for file in $files
        if head -n 1 $file | string match --quiet --regex "\"cwd\":\"$cwd\""
            echo $file
            return
        end
    end
    echo 'inline agent: no conversation here' >&2
    return 1
end

# Ends the conversation, if there is one, and prints how to resume it.
function _inline_agent_end
    set --erase _inline_agent_quit_until
    set --query _inline_agent_live || return 1
    set --erase _inline_agent_live
    set --local id (string match --regex --groups-only '([0-9a-f]{8})\.jsonl$' -- $_inline_agent_session)
    test -n "$id" || return 1
    echo "  ↺ agent resume $id"
end

# One request, shown below the command line as it goes:
#   _inline_agent_converse SOURCE TEXT [FIELD...]
# Sets _inline_agent_result to done, answer, error or cancelled, and
# _inline_agent_proposal to the proposed command, if any.
#
# It polls: fish holds signals while an event handler runs, as this one
# does after a comment. Ctrl-C ends the polling without a chance to clean
# up, so _inline_agent_interrupted does that at the next prompt.
function _inline_agent_converse --argument-names source text
    set --local kind new
    set --local fields "source $source" "cwd $PWD" "text $text" $argv[3..]
    set --erase _inline_agent_quit_until
    # The session goes with each follow-up, for an engine that restarted or
    # never held it, as after agent resume.
    if set --query _inline_agent_live
        set kind chat
        set --append fields "session $_inline_agent_session"
    else
        set --erase _inline_agent_session
    end
    set --query argv[3] && set kind refine
    _inline_agent_send $kind $fields
    set --global _inline_agent_id $_inline_agent_request_id
    set --global _inline_agent_status running
    set --global _inline_agent_result cancelled
    set --global _inline_agent_request $text
    set --erase _inline_agent_proposal _inline_agent_lines _inline_agent_tokens _inline_agent_activity
    # for _inline_agent_interrupted, in case Ctrl-C ends this early
    set --global _inline_agent_foreground
    _inline_agent_progress running

    set --local frames ⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏
    set --local tick 0
    set --local answered 0
    set --local trail_shown 0
    set --local text_shown 0
    set --local opened false
    set --local muted (set_color brblack)
    set --local normal (set_color normal)
    # The spinner has a line of its own, so that whatever ends this finds
    # the cursor at the start of a line.
    echo
    set --global _inline_agent_spinner

    while true
        sleep 0.1
        set tick (math $tick + 1)
        if not _inline_agent_read
            if not kill -0 $_inline_agent_engine 2>/dev/null
                set --global _inline_agent_lines 'status error' 'error the engine stopped'
            else
                _inline_agent_spin $frames[(math "$tick % 10 + 1")]
                continue
            end
        end
        set --local new_status (_inline_agent_field status)
        _inline_agent_erase 1

        # finished tools, then whole lines of the reply, as they come
        set --local trail (_inline_agent_field trail)
        while set --query trail[(math $trail_shown + 1)]
            set --local entry $trail[(math $trail_shown + 1)]
            string match --quiet 'running *' -- $entry && break
            set opened true
            echo '  '(_inline_agent_trail_line $entry)
            set trail_shown (math $trail_shown + 1)
        end
        set --local text (_inline_agent_field text)
        set --local complete (count $text)
        test $new_status = running && set complete (math $complete - 1)
        if test $complete -gt $text_shown
            set opened true
            _inline_agent_indent $text[(math $text_shown + 1)..$complete]
            set text_shown $complete
        end

        set --global _inline_agent_status $new_status
        switch $new_status
            case running
                echo
                _inline_agent_spin $frames[(math "$tick % 10 + 1")]
            case asking approve
                set --local ask (_inline_agent_field ask)
                if test "$ask" = $answered
                    echo
                    continue
                end
                set --erase _inline_agent_spinner
                set --global _inline_agent_selected 1
                set --local answer
                set --global _inline_agent_reading
                while test -z "$answer"
                    read --prompt _inline_agent_question_prompt answer || break
                    set answer (_inline_agent_answer_text $answer)
                end
                set --erase _inline_agent_reading
                # the question gives way to a line of its own
                _inline_agent_erase (math (count (_inline_agent_question_panel)) + 1)
                if test -z "$answer"
                    echo -s $muted '  ↳ cancelled' $normal
                    _inline_agent_cancel_request
                    break
                end
                _inline_agent_send answer "text $answer"
                set answered $ask
                if test $new_status = asking
                    echo -s $muted '  ↳ ' (_inline_agent_field question) ' ' $normal $answer
                else
                    echo -s $muted '  ↳ ' $normal (_inline_agent_field run) $muted ' · ' $answer $normal
                end
                echo
                set --global _inline_agent_spinner
            case done
                set --global _inline_agent_proposal (_inline_agent_field command)
                $opened && echo -s $muted '  ' (_inline_agent_tokens_text) $normal
                break
            case answer
                $opened && echo -s $muted '  ' (_inline_agent_tokens_text) $normal
                break
            case error
                echo -s (set_color red) '  ' (_inline_agent_field error) $normal
                break
            case '*'
                break
        end
    end
    _inline_agent_progress off
    set --global _inline_agent_result $_inline_agent_status
    set --query _inline_agent_session && set --global _inline_agent_live
    set --erase _inline_agent_foreground _inline_agent_spinner _inline_agent_id _inline_agent_status
end

# Redraws the line below the cursor with FRAME and what the agent does now.
function _inline_agent_spin --argument-names frame
    printf '\e[F\e[K%s%s%s\n' (set_color brblack) (string join ' ' -- $frame $_inline_agent_activity (_inline_agent_tokens_text)) (set_color normal)
end

# Moves up over the last N lines and clears them.
function _inline_agent_erase --argument-names lines
    printf '\e[%dF\e[J' $lines
end

# The next command line, after a request: the proposed command, or the
# conversation going on after a text answer.
function _inline_agent_follow_up
    switch $_inline_agent_result
        case done
            _inline_agent_chat off
            commandline --replace -- $_inline_agent_proposal
            set --global _inline_agent_suggested
        case answer
            _inline_agent_chat on
            commandline --replace '# '
        case '*'
            _inline_agent_chat off
    end
end

# Sends the engine a request of KIND with "key value" fields, starting the
# engine if there is none, and sets _inline_agent_request_id to its id.
function _inline_agent_send --argument-names kind
    set --global _inline_agent_request_id (math $_inline_agent_request_id + 1)
    set --local lines "inline-agent-request 1" "id $_inline_agent_request_id" "kind $kind"
    for field in $argv[2..]
        set --append lines (string replace --all \n ' ' -- $field)
    end
    mkdir -p $_inline_agent_dir
    printf '%s\n' $lines >$_inline_agent_dir/request.tmp
    mv -f $_inline_agent_dir/request.tmp $_inline_agent_dir/request

    # A starting engine reads the request once it has written ready.
    if set --query _inline_agent_engine && kill -0 $_inline_agent_engine 2>/dev/null
        test -e $_inline_agent_dir/ready && kill -USR2 $_inline_agent_engine
        return
    end
    rm -f $_inline_agent_dir/ready
    inline-agent.ts serve --dir $_inline_agent_dir --notify $fish_pid >/dev/null 2>&1 &
    set --global _inline_agent_engine $last_pid
    disown $_inline_agent_engine
end

function _inline_agent_cancel_request
    _inline_agent_send cancel
    _inline_agent_progress off
    set --global _inline_agent_status cancelled
end

# Reads the engine's state about the current request, and fails if there is
# none. Keeps its lines in _inline_agent_lines for _inline_agent_field.
function _inline_agent_read
    set --local lines (cat $_inline_agent_dir/state 2>/dev/null)
    test "$lines[1]" = "inline-agent-state 2" || return 1
    set --local id (string match --regex --groups-only '^id (.*)' -- $lines)
    test "$id" = "$_inline_agent_id" || return 1

    set --global _inline_agent_lines $lines
    set --local session (_inline_agent_field session)
    test -n "$session" && set --global _inline_agent_session $session
    set --global _inline_agent_tokens (_inline_agent_field input) (_inline_agent_field output)
    set --global _inline_agent_activity (_inline_agent_field activity)
    set --global _inline_agent_options (_inline_agent_field option)
    return 0
end

function _inline_agent_field --argument-names key
    string match --regex --groups-only "^$key (.*)" -- $_inline_agent_lines
end

# Conversation mode. The autosuggestion would offer the last request again.
function _inline_agent_chat --argument-names state
    if test $state = on
        set --query _inline_agent_chat && return
        set --global _inline_agent_chat
        set --global fish_autosuggestion_enabled 0
    else
        set --query _inline_agent_chat || return
        set --erase _inline_agent_chat
        set --erase --global fish_autosuggestion_enabled
    end
end

# The engine signals each change, for frontends that wait for one, and the
# Ctrl-C notice signals that its time is up. Without a handler, SIGUSR1
# would end fish.
function _inline_agent_on_signal --on-signal USR1
    set --query _inline_agent_quit_until || return
    _inline_agent_quitting && return
    set --erase _inline_agent_quit_until
    commandline --function repaint
end

# The terminal's own progress indicator, where it has one (OSC 9;4).
function _inline_agent_progress --argument-names state
    set --local code 0
    test $state = running && set code 3
    test "$_inline_agent_progress_code" = $code && return
    set --global _inline_agent_progress_code $code
    isatty stderr && printf '\e]9;4;%s\a' $code >&2
end

# The tokens the agent wrote. Those it reads are mostly the same prompt and
# tools each time, so their count says little.
function _inline_agent_tokens_text
    set --local count $_inline_agent_tokens[2]
    test -n "$count" && test $count -gt 0 || return
    if test $count -ge 1000
        set count (math --scale=1 $count / 1000)k
    end
    echo "$count tokens"
end

function _inline_agent_wrap
    printf '%s\n' $argv | fold -s -w (math "max(20, $COLUMNS - 4)")
end

function _inline_agent_trail_line
    set --local entry (string split --max 2 ' ' -- $argv[1])
    set --local mark (set_color brblack)…
    switch $entry[1]
        case ok
            set mark (set_color green)✓
        case failed
            set mark (set_color red)✗
        case declined
            set mark (set_color yellow)⊘
    end
    echo -s $mark ' ' (set_color brblack) $entry[2] ' ' (set_color normal) (string shorten --max (math "max(20, $COLUMNS - 20)") -- "$entry[3]")
end

# Lines of the agent's, wrapped and indented under the request.
function _inline_agent_indent
    # fold keeps color codes intact, since they hold no spaces
    _inline_agent_wrap $argv | string replace --regex '^' '  '
end

# The question or approval that waits for an answer.
function _inline_agent_question_panel
    set --local muted (set_color brblack)
    set --local normal (set_color normal)
    if test "$_inline_agent_status" = approve
        echo -s '  ' (set_color yellow) '$ ' $normal (_inline_agent_field run | fish_indent --ansi)
        _inline_agent_indent $muted(_inline_agent_field reason)$normal
        echo -s $muted '  y runs · a runs all in this conversation · e edits · n or a reason declines' $normal
        return
    end
    _inline_agent_indent (set_color cyan)'? '$normal(_inline_agent_field question)
    for i in (seq (count $_inline_agent_options))
        set --local option " $_inline_agent_options[$i] "
        if test "$i" = "$_inline_agent_selected"
            set option (set_color --reverse)$option$normal
        end
        echo -s '  ' (set_color yellow) $i $normal $option
    end
    set --local footer 'type an answer · Enter sends · Ctrl-C cancels'
    set --query _inline_agent_options[1] && set footer 'Up, Down or a number picks · Enter sends · Ctrl-C cancels'
    echo -s $muted '  ' $footer $normal
end

# read's prompt, redrawn as Up and Down move the pick
function _inline_agent_question_prompt
    _inline_agent_question_panel
    switch "$_inline_agent_status"
        case approve
            echo -n -s '  ' (set_color --bold yellow) 'run? › ' (set_color normal)
        case '*'
            echo -n -s '  ' (set_color --bold cyan) '› ' (set_color normal)
    end
end

# An option's number, or an empty answer with an option picked, stands for
# the option.
function _inline_agent_answer_text
    set --local answer (string trim -- "$argv")
    if test -z "$answer" && set --query _inline_agent_selected _inline_agent_options[1]
        set answer $_inline_agent_selected
    end
    if string match --quiet --regex '^\d+$' -- $answer && set --query _inline_agent_options[$answer]
        set answer $_inline_agent_options[$answer]
    end
    echo $answer
end

# # on an empty command line starts a comment to the agent.
function _inline_agent_hash
    if test -n "$(commandline --current-buffer)"
        commandline --insert '#'
        return
    end
    _inline_agent_chat on
    commandline --insert '# '
    commandline --function repaint
end

function _inline_agent_enter --description 'Ask the inline agent, or execute'
    # read in a request uses these bindings too
    if set --query _inline_agent_reading
        commandline --function execute
        return
    end
    set --local buffer (commandline --current-buffer | string collect)

    # The request runs once fish has put the line in the scrollback.
    if string match --quiet --regex '^\s*#' -- $buffer
        set --local request (string trim -- "$buffer" | string replace --regex '^#\s*' '')
        if test -z "$request"
            _inline_agent_chat off
            commandline --replace ''
            commandline --function repaint
            return
        end
        if not set --query _inline_agent_chat
            _inline_agent_chat on
            commandline --function repaint
        end
        set --global _inline_agent_pending $request
        commandline --function execute
        return
    end

    # Any other line leaves the conversation, and an empty one does only that.
    if set --query _inline_agent_chat
        _inline_agent_chat off
        if test -z "$(string trim -- $buffer)"
            commandline --function repaint
            return
        end
    end

    # Only a suggestion that has not run yet: elsewhere a trailing comment is
    # the user's own note. The line becomes a comment, so that it does not run.
    if set --query _inline_agent_suggested
        and string match --quiet --regex '^(?<command>.*\S)\s+#\s*(?<note>\S.*)$' -- $buffer
        set --global _inline_agent_pending $note "command $command"
        commandline --replace -- "# $buffer"
        commandline --function execute
        return
    end

    # Its own proposal, edited or not, and the agent command follow the
    # conversation up; any other command ends it.
    if not set --query _inline_agent_suggested
        and string match --quiet --regex '\S' -- $buffer
        and not string match --quiet --regex '^\s*agent(\s|$)' -- $buffer
        set --local note (_inline_agent_end)
        and set --global _inline_agent_note $note
    end
    commandline --function execute
end

# Ctrl-C clears a comment to the agent, then leaves the conversation, then
# ends it.
function _inline_agent_cancel --description 'Leave or end the conversation, else cancel the command line'
    if set --query _inline_agent_reading
        commandline --function cancel-commandline
        return
    end
    set --local buffer (commandline --current-buffer | string collect)
    if set --query _inline_agent_chat
        if string match --quiet --regex '^\s*#\s*\S' -- $buffer
            commandline --replace '# '
            return
        end
        _inline_agent_chat off
        commandline --replace ''
        if set --query _inline_agent_live
            set --global _inline_agent_quit_until (math (date +%s) + $_inline_agent_quit_seconds)
            # for the notice to go once its time is up
            sh -c "sleep $_inline_agent_quit_seconds; kill -USR1 $fish_pid" &
            disown $last_pid
        end
        commandline --function repaint
        return
    end
    if test -z "$buffer" && _inline_agent_quitting
        set --local note (_inline_agent_end)
        and set --global _inline_agent_note $note alone
        # Running the empty line, unlike cancelling it, leaves the prompt's
        # last form in the scrollback.
        commandline --function execute
        return
    end
    commandline --function cancel-commandline
end

# Whether a first Ctrl-C has just left the conversation.
function _inline_agent_quitting
    set --query _inline_agent_quit_until || return 1
    test (date +%s) -lt $_inline_agent_quit_until
end

# Backspace over the # that starts the conversation leaves it.
function _inline_agent_backspace
    if set --query _inline_agent_chat
        and string match --quiet --regex '^#\s*$' -- "$(commandline --current-buffer)"
        _inline_agent_chat off
        commandline --replace ''
        commandline --function repaint
        return
    end
    commandline --function backward-delete-char
end

# Up and Down pick an option while the agent asks; fails otherwise, for the
# binding to do as usual.
function _inline_agent_pick --argument-names step
    if test "$_inline_agent_status" != asking
        or not set --query _inline_agent_options[1]
        return 1
    end
    set --local count (count $_inline_agent_options)
    set --global _inline_agent_selected (math "($_inline_agent_selected - 1 + $step + $count) % $count + 1")
    commandline --function repaint
end

function _inline_agent_open --description "Open the inline agent's conversation in pi"
    set --query _inline_agent_session || return
    commandline --replace -- 'agent open'
    commandline --function execute
end

function _inline_agent_preexec --on-event fish_preexec
    set --erase _inline_agent_suggested
end

function _inline_agent_postexec --on-event fish_postexec
    set --query _inline_agent_pending || return
    set --local pending $_inline_agent_pending
    set --erase _inline_agent_pending
    _inline_agent_converse comment $pending
    _inline_agent_follow_up
end

# Ctrl-C ends a request shown in the foreground without letting it clean
# up. The request goes back on the command line, for another try.
#
# The SIGINT handler only makes fish run fish_prompt handlers at the prompt
# that the interruption leads to; without one, they wait for the next.
function _inline_agent_on_interrupt --on-signal INT
end

function _inline_agent_interrupted --on-event fish_prompt
    set --query _inline_agent_foreground || return
    set --query _inline_agent_spinner && _inline_agent_erase 1
    echo -s (set_color brblack) '  ↳ cancelled' (set_color normal)
    contains -- "$_inline_agent_status" running asking approve && _inline_agent_cancel_request
    set --erase _inline_agent_foreground _inline_agent_spinner _inline_agent_reading _inline_agent_id _inline_agent_status
    commandline --replace -- "# $_inline_agent_request"
end

function _inline_agent_exit --on-event fish_exit
    _inline_agent_progress off
    _inline_agent_end | string replace --regex '^' (set_color brblack) | string replace --regex '$' (set_color normal)
    set --query _inline_agent_engine && kill $_inline_agent_engine 2>/dev/null
    rm -rf $_inline_agent_dir
end
