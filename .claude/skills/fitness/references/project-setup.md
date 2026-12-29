# project setup

`node <fitness>/src/runner/command-line/command-line.cli.ts project setup [--root <folder>] [--config <file>] [--allow-destructive <path>]... [--text]`

Run from the fitness repository's checkout, never from a project's copy: it writes into the project
at `--root` everything the project runs the functions with, and prints what it wrote.

| Option                       | Gives                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--root <folder>`            | The project's root, a pnpm workspace or a single package; the folder the call starts in when it is not given                                                                                                                                                                                                                                                 |
| `--config <file>`            | A JSON file of the project's values, `fitness.config.json`'s fields (`src/runner/fitness-config/fitness-config.ts`), read only when the project holds none; without it they are derived from the packages: `frontend` from who ships React, the defaults for the rest. No field names a context or a composition root: each run finds them by their location |
| `--allow-destructive <path>` | Once per path a `destructive-action` error named: lets the setup replace it. Only on the owner's yes, asked with the paths named                                                                                                                                                                                                                             |

## Setting a project up, from start to finish

Once per project, in this order:

1. **The project's own functions that fitness lacks move into fitness first.** A function that
   checks what any project could have moves into the fitness repository with its records, so the
   copy replaces it; one that checks what only that project has stays in the project.
2. **The project's own copies of the functions fitness ships leave it**: their code, their
   scripts and their records.
3. **Run `pnpm install`, the setup, `pnpm install` again, then `pnpm format`**: the setup refuses
   a project whose dependencies are not installed, the second install links the copy, and the
   format brings the files the setup wrote to the project's formatting. Each install
   runs outside the sandbox when the project's `prepare` script writes `.git/config`: the
   sandbox always denies that file.
4. **The project's gate runs the copy**: its `check` script runs `fitness project check`, unscoped (a
   scoped run is no verdict), and its pre-commit hook runs `fitness reference generate --staged` where
   packages record their contracts ([reference-generate.md](reference-generate.md)).
5. **The project's own tools leave the copy out**: its lint, format and dead-code
   tool, and any type check but the root `tsconfig.json`'s, skip `packages/fitness`, which the fitness repository's own gate checks.
6. **`@thyi/test-config`'s setup, then this one again**: test-config adds Stryker and fast-check,
   which call for functions the first run had no reason to install, and test-config adds the fitness
   steps to its gates only where fitness is set up.
7. **Its gate passes** before the commit that sets it up.

Later, code that calls for a function the copy does not hold fails
`runner/run-checks/function-not-installed`: run the setup again, then `pnpm install`. The new
function's list takes every failure it finds.

**Run the setup again with the copy's dependencies installed**: when the fitness it brings differs from the
copy's, it runs the copy's own functions before it replaces them, to tell what a new convention finds from
what the project broke since. A copy that cannot run lists nothing new, and the next check reports it.

The project runs on Node 26 or later: the functions use the global `Temporal`.

## What it writes

| Path                                                                    | What                                                                                                                                                                                                                                                         | On a second run                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `packages/fitness`                                                      | The copy: the runner and the runtime files of the functions the project needs, read from its files at each setup, a manifest with the `fitness` bin and `fitness.copy.json`, which holds fitness's version, the prd skill's and every entry the setup listed | Replaced                                                                                    |
| `package.json`                                                          | `@repo/fitness: workspace:*` among the devDependencies                                                                                                                                                                                                       | Kept                                                                                        |
| `pnpm-workspace.yaml`                                                   | The overrides the copy's dependencies need; `packages/fitness` listed when no pattern holds it, the one member of a single package's workspace; the file written when the project holds none                                                                 | Kept                                                                                        |
| `fitness.config.json`                                                   | The `--config` file's values, or the ones derived from the packages, when the project holds none: the project's from then on, but for a key fitness no longer reads, which is removed                                                                        | A retired key removed                                                                       |
| `tsconfig.json`                                                         | `packages/fitness` among its `exclude`, when the root's would read the copy; nothing else changes                                                                                                                                                            | Kept                                                                                        |
| `.fitness/pending/<characteristic>/<subcharacteristic>/<function>.json` | The current failures of a function new to the project; the list of one it does not need, or fitness no longer ships, deleted                                                                                                                                 | An entry that no longer fails is removed; one is added only for what a new convention finds |
| `.claude/skills/fitness`                                                | This skill                                                                                                                                                                                                                                                   | Replaced                                                                                    |
| `.claude/settings.json`                                                 | The deny rules `Edit(/packages/fitness/src/**)`, `Edit(/packages/fitness/package.json)` and `Edit(/packages/fitness/fitness.copy.json)`, `sandbox.enabled: true` and a PreToolUse hook running the copy's guard, beside the project's own settings           | Joined again, never doubled                                                                 |
| `<context home>/core/types/with-session.ts`                             | The withSession helper, in a project one of whose composition roots is a NestJS app (its package.json names @nestjs/core): one copy in each context home, the `src/` that holds contexts, so no package imports another's                                    | Replaced                                                                                    |
| `<context home>/core/types/session-user-id.ts`                          | The `SessionUserId` brand the helper imports, beside it in each context home, in the same projects                                                                                                                                                           | Replaced                                                                                    |

Then run `pnpm install`, which links the copy, and `pnpm format`, which brings the files the setup
wrote to the project's formatting: the answer's `next` lists them in their order.

```json
{ "written": [ "packages/fitness", … ], "next": [ "pnpm install", "pnpm format" ] }
```

## The guard

In a set-up project an agent cannot edit `packages/fitness`, three ways at once:

- **The deny rules** refuse every file-writing tool on the copy's own files (never its `node_modules`, which `pnpm install` writes) (`Edit`, `Write`, `MultiEdit`,
  `NotebookEdit`) and a shell command Claude Code sees writing there.
- **The sandbox** applies the same rule to every sandboxed command, so a write a command makes on
  its own (`node -e`, a script) fails with `EPERM`. A command that runs outside the sandbox (the
  user's `excludedCommands`) is not held by it.
- **The guard's hook** refuses an edit of a file there and a shell command that writes there
  (`sed -i`, `perl -pi`, `cp`, `mv`, `rm`, a redirect), with exit code 2 and a reason that tells
  the agent editing the copy is forbidden by any route and to stop trying.

A defect in a function is fixed in the fitness repository, then the setup is run again.

## What it never replaces unasked

The setup refuses, writing nothing, when the project holds something of its own where the setup writes:
a `packages/fitness` without `fitness.copy.json`, a `.claude/skills/fitness` in a project that holds no
marked copy, or a `with-session.ts` or `session-user-id.ts` without the setup's header. The error
`destructive-action` names each path, and its fix is the same command allowing them. Name the paths
to the owner, and run that command only on their yes.

## Errors

An error is `{ "error": { "code", "problem", "fix", … } }`, and nothing is written:

| Code                         | Exit | Means                                                                                                  |
| ---------------------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| `destructive-action`         | 1    | The setup would replace what it did not write; `paths` holds each                                      |
| `configuration-invalid`      | 1    | The project's configuration, or the `--config` file, breaks the schema; `failures` holds one per field |
| `configuration-file-missing` | 1    | The `--config` file does not exist                                                                     |
| `dependencies-missing`       | 1    | The root holds no `node_modules`: run `pnpm install` first                                             |
| `usage`                      | 2    | The words of the call cannot be read; the fix is the usage of the command                              |
