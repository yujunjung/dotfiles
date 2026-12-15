# shellcheck shell=bash disable=SC2016 # regexes, not expansions
section --name env --comment '#' --description 'PATH shared with zsh' <<'EOF'
. "$HOME/.config/shell/env.sh"
EOF

section --name shell --comment '#' --description 'Omarchy defaults, else mise' <<'EOF'
# its PATH entries (command wrappers) go in front of ours
omarchy=/usr/share/omarchy/default/bash
if [ -r "$omarchy/env-bootstrap" ]; then
  . "$omarchy/env-bootstrap"
fi

case $- in
  *i*)
    if [ -r "$omarchy/rc" ]; then
      . "$omarchy/rc" # prompt, aliases and mise activation
    else
      eval "$(mise activate bash)"
    fi
    ;;
esac
unset omarchy
EOF

# the stock ~/.bashrc of Arch and Omarchy, which the above replaces
section --name stock-header --description 'Arch header' \
  --erase --match '^#\n# ~/\.bashrc\n#$'
section --name stock-env --description 'stock Omarchy environment' \
  --erase --match '(^# Omarchy environment.*\n)?^\[\[ -r /usr/share/omarchy/default/bash/env-bootstrap \]\] && source .*$'
section --name stock-guard --description 'stock interactive check' \
  --erase --match '(^# If not running interactively.*\n)?^\[\[ \$- != \*i\* \]\] && return$'
section --name stock-rc --description 'stock Omarchy rc' \
  --erase --match '(^# All the default Omarchy.*\n^# \(don.t mess.*\n)?^source "\$OMARCHY_PATH/default/bash/rc"$'

section --name local --placeholder --description 'your own lines'
