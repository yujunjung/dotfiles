# Global instructions

- Write all artifacts in English: code, code comments, docs, commit messages, PR titles and descriptions. Chat replies to the user stay in Korean.
- Use `rex` (manual: `rex skill show`) for slow commands, background servers, interactive shells, and delegating to agents. Open their panes with `--focus=false`, start servers from a shell in their own tab, wait with `rex wait` instead of sleeping, and close the panes you opened with `rex block close` when done.
- Use `agent-desktop` to see and operate desktop apps. Before the first use, run `agent-desktop skills get desktop` and `agent-desktop skills get platform`, and follow them.
- I review code before it is pushed. Before any `git push`, open the outgoing changes with `tuicr -r <upstream>..HEAD` in a Rex pane beside yours (add `-w` to include uncommitted changes), then wait. Read my comments with `tuicr review list --repo <dir>` and `tuicr review comments --repo <dir> --session <slug>`. Push only after I approve.
