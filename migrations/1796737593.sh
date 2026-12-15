echo "Apply the shell templates and drop what chezmoi set up"
dotfiles-apply --all

for link in "$HOME/.gitconfig.shared" "$HOME/.gitignore_global"; do
  if [ -L "$link" ]; then rm "$link"; fi
done

# the generated ~/.gitconfig keeps only the identity
config="$HOME/.gitconfig"
if grep -qs 'gitconfig\.shared' "$config"; then
  git config --file "$config" --unset-all include.path
  git config --file "$config" --remove-section include 2>/dev/null || true
  for host in github.com gist.github.com; do
    git config --file "$config" --remove-section "credential.https://$host" || true
  done
  sed -i.bak '/chezmoi/d; /empty helper drops/d' "$config" && rm "$config.bak"
fi

# Omarchy's include of the old shader path
config="$HOME/.config/ghostty/config"
if [ -f "$config" ] && [ ! -L "$config" ]; then
  sed -i.bak '\|dotfiles/ghostty/shader\.conf|d' "$config" && rm "$config.bak"
fi

# fisher reinstalls into its vendor directory once ~/.config/fish is linked
if [ ! -L "$HOME/.config/fish" ] && command -v fish >/dev/null 2>&1; then
  # shellcheck disable=SC2016 # fish code
  fish -c '
    for var in (set -Un | string match -- "_fisher_*")
      set -e $var
    end
    set -e DOTFILES_DIR
    set -e MISE_FISH_AUTO_ACTIVATE
    true # erasing a variable that is not set fails
  ' </dev/null
fi
