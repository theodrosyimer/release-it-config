# config init

`pnpm exec test-config config init [--allow-destructive test-config.config.json] [--text]`

Writes `test-config.config.json` at the project's root, holding every setting of the preset at its
value (the budgets' defaults are the contract's, not the preset's), then edit it: its settings are described by `test-config config schema`
([config-schema.md](config-schema.md)).

| The project                                                   | It prints, on standard output, exit code 0                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| has no configuration                                          | `{ "written": ["test-config.config.json"] }`                             |
| holds the file at the preset's values already                 | `{ "written": [] }`                                                      |
| keeps its configuration in `package.json`'s `test-config` key | `{ "written": [], "notices": [...] }`: no file is written beside the key |
| holds another file, and the flag names it                     | `{ "written": [], "replaced": ["test-config.config.json"] }`             |

A file the project wrote is the project's: without the flag, the command writes nothing, prints
`{ "error": { "code": "destructive-action", "paths": ["test-config.config.json"], ... } }` on
standard output and exits 1. Ask the owner, naming the path, and run the command its `fix` gives
only on their yes: `--allow-destructive <path>`, once per path the refusal named.

`package-json-missing` and the `usage` fault are as for `config check`
([config-check.md](config-check.md)).
