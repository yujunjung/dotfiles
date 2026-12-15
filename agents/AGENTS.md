# Global instructions

- Write everything in English: chat replies, code, code comments, docs, commit messages, PR titles and descriptions.
- Use `rex` (manual: `rex skill show`) for slow commands, background servers, interactive shells, and delegating to agents. Open their panes with `--focus=false`, start servers from a shell in their own tab, wait with `rex wait` instead of sleeping, and close the panes you opened with `rex block close` when done.
- Use `agent-desktop` to see and operate desktop apps. Before the first use, run `agent-desktop skills get desktop` and `agent-desktop skills get platform`, and follow them.
- Code is reviewed before it is pushed. When changes are ready for review, run `rex-review-pane open -t '<short title>'` in `~/dotfiles/bin`. It shows what changed this turn in the repository's hunk pane, opening one if there is none, and labels it with the title. It also takes a range such as `HEAD~2..` or `a..b`.
- Never close the pane, since hunk loses my comments when it closes. My comments come with my next message, and `rex-review-pane collect` prints the new ones at once. To leave notes in the pane, follow `hunk skill show hunk-review`.
- A change passes review unless a comment says otherwise. Do not wait for approval: address the comments that come and treat the rest as passed.
- Stage like jj tracks: `git add -A` after each change, `git restore --staged` to undo. Ignore files in the repository's `.gitignore`, never a global one; check `git status` for untracked files before the first `git add -A` in a repository.
- Commit and push only when I ask.
- Never write comments, docs, or commit messages that restate what changed or repeat what is already said elsewhere. They explain why, not the diff. Planning notes while drafting code are fine, but remove them before review.
