# Code style

## Readability

- Prefer plain, spelled-out code to clever or terse idioms. Constructs keep
  their usual meaning.
- Prefer statements and loops to functional patterns. Keep code debuggable:
  every frame in a stack trace should have a name.
- Prefer explicit iteration to deep recursion, and bound the depth of anything
  that recurses over input.
- Keep the main path flat: handle special cases first and leave early.
- Each variable is introduced on its own, where it is first needed.
- Well-known abbreviations are recommended, as long as they are unambiguous.

## Abstraction

- Abstract to name a concept, not to remove duplication.
- Every function earns its place with behavior of its own. Fixed values are
  constants, not functions.
- Build small, low-level blocks and compose them at the top, rather than
  stacking layers. Blocks do the work; callers decide policy and presentation.
- Start with functions and plain data. Share behavior through interfaces, not
  inheritance from concrete classes.
- Solve the case at hand, in a shape that leaves the likely next case easy.

## Version control

- Write for the next reader of the code and of its diffs: keep a feature in
  one place, lay out code so that a change touches few lines, and leave alone
  what the change is not about.
- Comments explain why the code is as it is. Remove notes written for
  yourself, and leave the history to commit messages.

## Versioning and compatibility

- Anything that leaves the process, to a file or the network, is an
  interface. Think about backward and forward compatibility before writing it.
- Formats, protocols and schemas carry their version in the data and reserve
  room to grow, as do the identifiers they define.

## Errors

- The more a tool changes, the stricter it is: never guess, and fail with a
  clear message. A tool that only shows things may degrade instead.

## Command-line tools

- Document the usage where the tool is defined, keep expected failures short
  and on stderr, and print output that a program can parse.
