# changes lint

`pnpm exec test-config changes lint [--text]`, at the project's root, inside its git work tree. The
setup writes it as `lint:check:changed`, one of the checks `verify:edit:run` runs at the same time,
after [changes-fix.md](changes-fix.md) ([project-setup.md](project-setup.md)).

Checks the lint of what the edit changed: runs `node --run lint:check -- <files>`, oxc-config's
type-aware check, its output on standard error, once over:

- the files the work tree changed against `HEAD` (staged, unstaged and untracked, a deleted one left
  out), and
- the files that import one of them, read from what their text imports: a change to `src/a.ts` can break
  `src/b.ts`, which imports it, without touching it,

each file once, those oxlint lints alone (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`,
`.cjs`). At a monorepo's root, one whose `pnpm-workspace.yaml` lists packages, it runs each
package's own `lint:check` from its folder over the files it holds,
`cd <package> && node --run lint:check -- <files from it>`, an importer in another package among them:
the root's `lint:check` checks the root's tooling alone, then hands the files to turbo, and
type-aware linting reads the configuration of the folder oxlint runs from. A file in no package is
not linted. With no such file it runs nothing, since `lint:check` given no file checks the whole
project. Then it prints on standard output:

```json
{
  "files": ["src/a.ts", "src/b.ts"],
  "ran": [{ "command": "node --run lint:check -- src/a.ts src/b.ts", "exitCode": 1 }]
}
```

- The exit code is `lint:check`'s: 0 when every run passed or none ran, 1 when one failed.
- `--text` prints one line per run for a person, `ran <command>: exit <code>`, or
  `ran nothing: no changed file to run over`.

It writes nothing. An unknown option or a word after the command is the `usage` fault, exit code 2,
its `fix` naming `test-config changes lint [--text]`.
