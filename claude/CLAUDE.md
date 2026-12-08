# Global instructions

- Write all artifacts in English: code, code comments, docs, commit messages, PR titles and descriptions. Chat replies to the user stay in Korean.
- Use `hc` (herdr-core; manual: `hc --skill`) for slow commands, background servers, interactive shells, and delegating to agents. Always use `--bg` for agents and servers, wait with `hc wait` instead of sleeping, and clean up with `hc kill` and `hc rm`.
- Use `agent-desktop` to see and operate desktop apps. Before the first use, run `agent-desktop skills get desktop` and `agent-desktop skills get platform`, and follow them.
