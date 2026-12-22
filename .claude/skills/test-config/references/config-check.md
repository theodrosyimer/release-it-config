# config check

`pnpm exec test-config config check [--text]`

Prints the settings in force, `{ "settings": { "browsers": [...] } }`, on standard output, exit
code 0; writes nothing. The settings are the shipped preset's, each one the project's
configuration gives replacing it whole: `{ "browsers": ["firefox"] }` means Firefox alone.
`--text` prints one line per setting for a person: `browsers: ["chromium"]`.

A fault prints `{ "error": { ... } }` on standard output and exits 1:

| `code`                  | When                                                                                                                          | What to do                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `configuration-invalid` | `paths` holds both `test-config.config.json` and `package.json#/test-config`: the configuration is written twice              | its `fix`: keep one of the two and remove the other                       |
| `configuration-invalid` | `paths` is `test-config.config.json`: the file is no valid JSON                                                               | repair the file; `see` is `test-config config schema`                     |
| `configuration-invalid` | `paths` points at the setting the schema refuses (`test-config.config.json#/browsers/0`, `package.json#/test-config/browser`) | its `problem` names what is allowed; `see` is `test-config config schema` |
| `package-json-missing`  | the folder holds no `package.json`                                                                                            | its `fix`: run it at the project's root                                   |

A wrong word is the `usage` fault, exit code 2, its `fix` naming the commands that exist.
