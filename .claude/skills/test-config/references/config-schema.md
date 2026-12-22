# config schema

`pnpm exec test-config config schema [--text]`

Prints the JSON Schema of the project's configuration on standard output, exit code 0; reads and
writes nothing. Read it for what each setting means: the schema is the one place the settings are
described.

- The configuration is `test-config.config.json` at the project's root, or the `test-config` key
  of its `package.json`, never both.
- Each setting it gives replaces the preset's value whole, a list included; a setting it leaves out
  keeps the preset's. A key the schema does not hold is refused.
- `browsers`: the browsers React DOM's component tests run in, each installed by the setup:
  `chromium`, `firefox` or `webkit`, the browsers Vitest's Playwright provider runs. The preset's:
  `["chromium"]`.
- `budgets`: the verify:edit and the pre-commit timing budgets, in seconds, `{ "edit": 5, "preCommit": 60 }`, each given
  replacing the contract's `BUDGETS` (2 for `edit`, 120 for `preCommit`), which the preset does not
  repeat; `test-config gate time` reads it ([gate-time.md](gate-time.md)). A budget of 0 or
  below is refused.
