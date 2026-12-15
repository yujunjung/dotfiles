echo "Replace tuicr with hunk"
link="$HOME/.config/tuicr"
if [ -L "$link" ]; then rm "$link"; fi
