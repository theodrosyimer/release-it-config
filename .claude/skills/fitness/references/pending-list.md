# pending list

`node <fitness>/src/runner/command-line/command-line.cli.ts pending list [--root <folder>] [--scope <folder>]... [--changed] [--function <characteristic>/<subcharacteristic>/<function>] [--text]`,
in a set-up project `pnpm fitness pending list`

Prints every failure the project's pending lists name that still fails, with what it says today: the work
still to fix. It writes nothing, and never judges the run: `fitness project check` does
([project-check.md](project-check.md)).

## Options

Every function reads the whole project; an option keeps a part of what they find, and two of them combine.

| Option                                                       | Keeps                                                                                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--root <folder>`                                            | Nothing: the project's root, the folder the call starts in when it is not given                                                                         |
| `--function <characteristic>/<subcharacteristic>/<function>` | The failures of that one function, the only one run                                                                                                     |
| `--scope <folder>`                                           | Those under that folder, from the root; once per folder, for several                                                                                    |
| `--changed`                                                  | Those of the files the work tree changes against HEAD, beside any `--scope`: the files alone, where `project check --changed` reads their whole context |
| `--text`                                                     | The count, then one line per failure, for a person, instead of the JSON                                                                                 |

## What it prints

One line of JSON, exit status 0, whatever is still to fix:

```json
{
  "total": 2,
  "byFunction": { "delivery/verification/test-data": 2 },
  "entries": [
    { "rule": "…", "path": "…", "characteristic": "…", "problem": "…", "fix": "…", "see": "…" }
  ]
}
```

- **`entries`** are sorted by path, then rule, in code-unit order, so a file's are together: open a file
  once and fix them all. One entry of a list that covers several failures shows each. `fix` is absent when
  none is known: `see` says where to look.
- **`fixed`**, only when there are any: the entries that no longer fail, `{ rule, path }`. Remove each from
  its list, `.fitness/pending/<characteristic>/<subcharacteristic>/<function>.json`: `project check` fails
  until then.
- **`notRead`**, only when there are any: the entries no run read, `{ rule, path }`, for one of two reasons:
  - the function applies to no package now: empty its list;
  - another failure stopped the rule, as `project check`'s notice `the rule did not run: <path>, <problem>`
    says: fix that failure, and keep the entry until its rule runs again.

## Errors

| Code                    | Exit | Means                                                                                                                        |
| ----------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| `fitness-broken`        | 1    | A list cannot be read, or a function could not run: `failures` holds each, with its fix, and no part of the lists is printed |
| `configuration-missing` | 1    | The root holds no `fitness.config.json`: the setup writes it                                                                 |
| `configuration-invalid` | 1    | It breaks its schema; `failures` holds one per field                                                                         |
| `unknown-function`      | 1    | `--function` names no function; the fix names every function                                                                 |
| `scope-missing`         | 1    | `--scope` names a folder that holds no file of the project; `paths` holds it                                                 |
| `usage`                 | 2    | The words of the call cannot be read; the fix is the usage of the command                                                    |
