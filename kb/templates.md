# Templates

`home/<path>.tmpl.sh` declares the next content of `~/<path>`. It is a bash
script that gets the current file as `$1` (`/dev/null` if there is none) and
calls `section` for each part of the file, from top to bottom.

```bash
section --name env --comment '#' --description 'shared PATH' <<'END'
. "$HOME/.config/shell/env.sh"
END

section --name old --erase --match '^export OLD=.*$'
section --name local --placeholder
```

| Declaration | Found | Not found |
| --- | --- | --- |
| stdin, with `--comment` or `--match` | replaced | inserted at its place |
| `--erase`, with `--comment` or `--match` | removed | nothing |
| `--placeholder` | keeps the text at that spot that nothing else claims | |
| `--placeholder --match` | kept as is; fixes the order | nothing |

## Options

- `--name` — unique within the template.
- `--comment PREFIX` — the file's line comment. The section is written between
  anchor lines, which identify it from then on:

  ```
  # >>> dotfiles:env - shared PATH >>>
  . "$HOME/.config/shell/env.sh"
  # <<< dotfiles:env <<<
  ```

- `--match REGEX` — a [Python regex](https://docs.python.org/3/library/re.html)
  in multiline mode. With `--comment` it is only needed to take over lines that
  have no anchors yet. Without it, it must match what the section writes.
- `--description TEXT` — shown in previews, errors and the begin anchor.

Prefer `--comment`. To drop an anchored section later, keep its name and use
`--erase --comment`.

## Commands

```bash
dotfiles-apply            # preview: what would be inserted, replaced or erased
dotfiles-apply -n .zshrc  # the same with a diff
dotfiles-apply .zshrc     # apply, keeping a backup
```

A pull does not touch these files. To roll a change out to other machines, add a
migration that applies the template.
