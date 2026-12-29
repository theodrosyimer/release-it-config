# changes fix

`pnpm exec test-config changes fix [--text]`, at the project's root, inside its git work tree. The
setup writes it as the first step of `verify:edit:run` ([project-setup.md](project-setup.md)), before
the checks, whatever it answers: `test-config changes fix; pnpm run --parallel --no-bail --workspace-root …`.

Fixes the files the work tree changed against `HEAD`: staged, unstaged and untracked ones git does
not ignore, a deleted one left out. It runs, each whatever the other answered, their output on
standard error:

1. `node --run lint -- <files>`, oxc-config's `oxlint --fix`, over the changed files oxlint lints:
   `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`;
2. `node --run format -- <files>`, oxc-config's `oxfmt`, over every changed file.

At a monorepo's root, one whose `pnpm-workspace.yaml` lists packages, `lint` is each package's own,
run from its folder over the files it holds, `cd <package> && node --run lint -- <files from it>`: the
root's `lint` lints the root's tooling alone, then hands the files to turbo. `format` stays the
root's, over every changed file. A changed file in no package is formatted, not linted.

A script with no file to run over is not run: given no file, it would run over the whole project.
Then it prints on standard output:

```json
{
  "files": ["src/parse.ts"],
  "ran": [
    { "command": "node --run lint -- src/parse.ts", "exitCode": 0 },
    { "command": "node --run format -- src/parse.ts", "exitCode": 0 }
  ]
}
```

- `files`: the changed files still on disk.
- `ran`: each script it ran, its command and its exit code; none when nothing changed.
- The exit code is 1 when a run failed, every run done all the same: a lint error `--fix` cannot fix
  fails it, and `verify:edit:run` goes on to its checks, where `lint:check:changed`
  ([changes-lint.md](changes-lint.md)) reports it.

`--text` prints one line per run for a person, `ran <command>: exit <code>`, or
`ran nothing: no changed file to run over`.

It writes the changed files only through the project's own `lint` and `format` scripts. An unknown
option or a word after the command is the `usage` fault, exit code 2, its `fix` naming
`test-config changes fix [--text]`.
