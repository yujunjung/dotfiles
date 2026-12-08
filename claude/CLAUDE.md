# Global instructions

- Write all artifacts in English: code, code comments, docs, commit messages, PR titles and descriptions. Chat replies to the user stay in Korean.
- Use `rex` (manual: `rex skill show`) for slow commands, background servers, interactive shells, and delegating to agents. Open their panes with `--focus=false`, start servers from a shell in their own tab, wait with `rex wait` instead of sleeping, and close the panes you opened with `rex block close` when done.
- Use `agent-desktop` to see and operate desktop apps. Before the first use, run `agent-desktop skills get desktop` and `agent-desktop skills get platform`, and follow them.
- I review code before it is pushed. A Stop hook (`~/dotfiles/bin/review-pane`) keeps a tuicr pane open beside yours, so do not open another one. Read my comments with the `tuicr` skill. Push only after I approve.
