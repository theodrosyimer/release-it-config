# project setup

`pnpm dlx @thyi/test-config project setup [--allow-destructive <path>]... [--browser <chromium|firefox|webkit>]... [--text]`, at the
project's root, after `@thyi/oxc-config` has set it up; fitness may set it up before or after.

Writes what the project's tests need, then runs `pnpm install` when it wrote anything, and prints
on standard output, exit code 0:

```json
{ "written": ["<path>", "..."], "replaced": [], "removed": [], "ran": ["pnpm install"] }
```

- `written`: every file it wrote, sorted: the Vitest configs (one per test level, and the root
  config), `package.json` (the test scripts, the gates, the pinned tooling: `verify:edit` runs
  `test-config gate time edit` and `verify:pre-commit` `test-config gate time pre-commit`, each
  timing its steps, `verify:edit:run` and `verify:pre-commit:run`, as
  [gate-time.md](gate-time.md) says; `verify:edit:run` runs `test-config changes fix`
  ([changes-fix.md](changes-fix.md)), then at the same time `ts:check`, `lint:check:changed`
  (`test-config changes lint`, [changes-lint.md](changes-lint.md)), `test:related` (Vitest's
  `--changed` run of the unit project, and the component project in a React package) and
  `test:architecture:changed` (`fitness project check --changed`)), the Stryker config, its `mutate` list
  empty for each round to add the pure modules that own a decision, and its patch when the package
  holds production source, `.gitignore`'s ignores of Stryker's sandbox
  and reports, and the gate in `.githooks/pre-commit`.
- `replaced`, `removed`: what it replaced or removed of the project's own, each path the owner
  allowed with `--allow-destructive <path>`, once per path: `{ path, was }`, and for a removed script
  `callers`, what still calls it.
  A Vitest config that calls this package's factory, or a root config that lists every project the
  setup would write, is the project's and stays as written, whatever options it adds. A Stryker
  config under another name than `stryker.config.mjs` is replaced, its `mutate` list with it: to keep
  the list, move it first to a `stryker.config.mjs` that spreads `STRYKER_PARENT_CONFIG`.
- Versions: a tool the package ships with, in its `dependencies`, stays there alone; a package's version past the setup's stays, and a tool the catalog lists keeps its own,
  but for Stryker's packages and `@thyi/test-config`.
- `notices`: what the owner should know that the setup could not do, when there is any. Without
  fitness, one says the gates run no `fitness project check`: run `project setup` again once
  `@repo/fitness` is in the root's `devDependencies`, and it adds those steps.
- `ran`: `pnpm install`, or nothing when it wrote nothing; then, for a React DOM package,
  `pnpm exec playwright install` with the browsers its component tests run in: the configuration's
  `browsers` ([config-schema.md](config-schema.md)), or those `--browser` names, once per browser.

In a pnpm and Turborepo monorepo, one whose `pnpm-workspace.yaml` lists packages of its own,
run it at the workspace's root, once for every package:

- each package with code under `src/` gets its level configs, its Stryker config when it mutates,
  and its level, type check and mutation scripts, its versions named `catalog:`; a package with
  no code gets nothing, and fitness's copy (`fitness.copy.json`) is no package;
- the root gets the config running every package's levels (a package whose component tests run in
  the browser left to its own `test:component`), the turbo tasks, the gates and level scripts
  through turbo (`verify:edit` and `verify:pre-commit` timing their steps, `verify:edit:run` and
  `verify:pre-commit:run`; a package holds none of them), the catalog of every version, its own
  `@thyi/test-config` and `vitest` (and the Stryker packages when a package mutates) named
  `catalog:`, the Stryker patch when a package mutates, and the skill once;
- the root's `verify:edit:run` runs `test-config changes fix`, then at the same time
  `ts:check:affected` (`turbo run ts:check --affected --continue`), `lint:check:changed` (each
  package's own `lint:check` from its folder, [changes-lint.md](changes-lint.md)), `test:related`
  (`vitest run --changed` over every `*-unit` and `*-component` project of the root config) and
  `test:architecture:changed`, through `pnpm run --parallel --no-bail --workspace-root`;
- the root's `verify:pre-commit:run` ends, when a package mutates, with `test:mutation:affected`
  (`pnpm --filter "[HEAD]" --workspace-concurrency=1 --if-present run test:mutation:incremental`):
  the fast mutation test of the packages git's changes against `HEAD` touch, one after another,
  never of a package that only depends on one; the root's `test:mutation:incremental`
  (`turbo run test:mutation:incremental`) runs every mutating package's;
- the configuration is the root's alone: a package's own `test-config` key is refused with
  `configuration-invalid` at its path.

Run again on a project it set up, it writes nothing and runs nothing. `--text` prints the same answer
for a person: `wrote <path>`, `replaced <path>`, `removed <path>` and `ran <command>`, one per line.

A refusal writes nothing but where its row says so, prints `{ "error": { ... } }` on standard output and exits 1:

| `code`                   | When                                                                            | What to do                                           |
| ------------------------ | ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `destructive-action`     | it would replace or remove what the project wrote; `paths` names each           | ask the owner; on their yes, run its `fix`           |
| `script-missing`         | `package.json` has no `lint:check`: oxc-config has not set the project up       | its `fix`: `pnpm dlx @thyi/oxc-config project setup` |
| `package-json-missing`   | the folder holds no `package.json`                                              | run it at the project's root                         |
| `install-failed`         | `pnpm install` failed; what the setup wrote stays, and no browser is downloaded | run its `fix`, `pnpm install`, then the setup again  |
| `browser-install-failed` | Playwright could not download a browser; what the setup wrote stays             | run its `fix`, the download alone                    |

`destructive-action` also holds `failures`, one per path: `problem` says what replacing or removing it
loses, `fix` the step that keeps it. Follow each `fix` first when the project needs what it names, then
run the setup again: only what is left to lose goes to the owner.

A wrong word is the `usage` fault, exit code 2, as for every command
([config-check.md](config-check.md)).
