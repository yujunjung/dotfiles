---
paths:
  - "**/*.py"
---

# Python style

Follows `code.md`; this adds what is specific to Python.

- Join paths with `Path.joinpath`, since `/` is division.
- Use a nested `def` instead of a `lambda`, so that the frame has a name.
- A command-line script takes its usage text from the module docstring.

## Scripts

- Self-contained: the standard library, or a uv script with inline
  dependencies.
- Type hints are not required. Formatted with ruff.

## Projects

- uv, ruff, and typed signatures. Tests when asked or when the project has
  them.
