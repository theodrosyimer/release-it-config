# project check

`node <fitness>/src/runner/command-line/command-line.cli.ts project check [--root <folder>] [--scope <folder>]... [--changed] [--function <characteristic>/<subcharacteristic>/<function>] [--text]`,
in a set-up project `pnpm fitness project check`

Runs every function fitness ships wherever it applies, in one order, with the values the
project's `fitness.config.json` gives, and prints one verdict.

## Where a function applies

A function may apply to some packages only, read from what each holds on every run: the command
line functions (`interaction-capability/…`) read a package whose `package.json` declares a `bin`.
A function that applies to no package is not run and prints nothing, and the setup leaves it out of
the project's `packages/fitness`. A package that comes to need one the copy does not hold fails with
`runner/run-checks/function-not-installed`, its fix to run the setup again
([project-setup.md](project-setup.md)). When the fact misleads (a
`bin` that writes no file, a command line run by `node` with no `bin`), `fitness.config.json`'s
`overrides` turn one function on or off for one package, each with its reason:

```json
{
  "overrides": [
    {
      "function": "interaction-capability/user-error-protection/destructive-action",
      "package": "packages/cli",
      "applies": false,
      "reason": "its bin only prints, it writes no file"
    }
  ]
}
```

An override with no reason, of a function that does not exist, or of a folder that is no package of
the project is `configuration-invalid`. A package is the root, or a member `pnpm-workspace.yaml`
lists (a `!` pattern excludes, as pnpm reads it); a `package.json` the workspace does not list, a
vendored copy or a test fixture, is none.

## The files that create a database client

`security/integrity/database-clients` fails on a client created anywhere but in the files
`fitness.config.json`'s `databaseClientBuilders` names, each from the root; empty, every client
fails:

```json
{ "databaseClientBuilders": ["apps/api/src/event-store/event-store-pool.ts"] }
```

## The folders the project did not write

`fitness.config.json`'s `thirdPartyFolders` names each folder whose files come from elsewhere, from the
root, with where it comes from; every function leaves it out:

```json
{ "thirdPartyFolders": [{ "folder": "vendors", "source": "npx skills add" }] }
```

No name makes a folder third-party but this list. An entry with no `source`, a folder that holds no file
of the project, or the project itself (`.`) is `configuration-invalid`. An entry a pending list holds for
a file of such a folder fails as fixed: remove it. Never name a folder of the project's own code to
silence a failure.

## Options

| Option                                                       | Gives                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `--root <folder>`                                            | The project's root; the folder the call starts in when it is not given                      |
| `--scope <folder>`                                           | A scoped run of that folder, from the root; once per folder, for several                    |
| `--changed`                                                  | A scoped run of the folders the work tree's changes against HEAD need, beside any `--scope` |
| `--function <characteristic>/<subcharacteristic>/<function>` | A scoped run of that one function, `maintainability/analysability/naming` for example       |
| `--text`                                                     | One line per notice, then per failure, for a person, instead of the JSON                    |

## When to scope a run

- **While working on a slice**, run the package or the context it sits in:
  `fitness project check --scope packages/modules/src/booking`. The architecture graph is then built from the
  scope's files and everything they import, so it is fast and still sees every cycle through the
  scope and every import leaving it.
- **After an edit**, run what the changes need: `fitness project check --changed`, each changed file's
  context or package, or the file itself when no package holds it, never a whole project. It is a scoped
  run all the same: never the verdict. When nothing changed, or only the setup's copy and third-party
  folders, it runs no function and a notice says so.
- **While fixing one finding**, run its function alone: `fitness project check --function maintainability/analysability/naming`,
  the function being the first two parts of the failure's `rule`. Both flags combine.
- **Before committing, always a full run**, with neither flag: a scoped run is not the verdict.
  Each function reads the scope's files alone, reading a file outside it only to resolve a rule
  (the brand's file, a table's declaration, a file the scope imports, a test that reaches it), never to check it: what
  depends on the scope is not checked. A failure on the project (`.`), such as a function that read
  nothing in the scope, shows as a notice on each folder of the scope; the commit gate and CI run
  the full run.

## What it prints

One line of JSON. A run that passes answers its result, exit status 0:

```json
{ "failures": [ … ], "notices": [ … ], "passed": true }
```

A run that does not pass answers an error, exit status 1:

```json
{ "error": { "code": "fitness-broken", "problem": "…", "fix": "…", "failures": [ … ], "notices": [ … ] } }
```

A run does not pass when a key function failed, a function could not run, or one the project needs is
not installed. A relevant function's failure lets it pass, and is in the result's `failures`.

- **Each failure** is `{ characteristic, alsoAtRisk?, rule, path, problem, fix?, see }`, sorted
  by rule, then path, in code-unit order: the characteristic most at risk, as
  `<characteristic>.<subcharacteristic>` (ISO/IEC 25010:2023, or the `requirements`, `delivery`,
  `compliance` and `agent` families: `maintainability.modularity`, `security.integrity`,
  `delivery.verification`); the others it puts at risk, when there are any; the stable id of the
  rule it breaks
  (`<characteristic>/<subcharacteristic>/<function>/<rule>`), the file at fault from the root, what broke, the fix when one is
  known, and where to look. Its shape: `fitness config schema`
  ([config-schema.md](config-schema.md)).
- **The listed failures come first among the notices**, on every run, one that runs no function included:
  `runner/pending-alert/still-listed`, how many are still to fix, and how many were fixed or added since the
  last commit; then `runner/pending-alert/to-fix`, one per failure with its problem, its fix and where to
  look, up to 10: every one when the run read no more than 10, or else those of the files you changed. Fix those of a file you
  open. `runner/pending-alert/list-not-read` names a list to empty, its function applying to no package. Read
  the others with `fitness pending list` ([pending-list.md](pending-list.md)).
- **Each notice** is `{ rule, path, message }`, and fails nothing: a rule that read nothing in
  this project; a folder of a `src/` beside a context that holds no `slices/`, `contracts/` or
  `glossary.json`, so no rule on a context reads it (`runner/project-contexts/folder-is-no-context`);
  or a function due for review (`runner/review-reminder/review-overdue`, reviewed
  more than a year before the run; `runner/review-reminder/no-review-recorded`). A review asks
  the fitness note's four questions (§3.6) and writes its date in the function's `last-review`
  decision.
- **A scoped run says so**: a result holds `scope`, `{ "folders"?, "function"? }`, the options it was
  given; an error holds the notice `runner/scoped-run/not-the-verdict`, which names them. Neither is
  the project's verdict. The runner's own failures (`runner/…`, a broken pending list for example)
  are kept in a scoped run.

With `--text`, a line each: a failure is
`<characteristic> (also <alsoAtRisk>): <path>: <problem>. Fix: <fix>. See <see>.`, the parenthesis left
out when it has no `alsoAtRisk` and the fix when it has none; a notice is
`notice: <path>: <message>.` A scoped run that passes starts with `scope: …`, what it read; a run that
does not pass starts with `fitness-broken: …`.

## Errors

| Code                    | Exit | Means                                                                         |
| ----------------------- | ---- | ----------------------------------------------------------------------------- |
| `fitness-broken`        | 1    | The run does not pass; `failures` holds each, with its fix                    |
| `configuration-missing` | 1    | The root holds no `fitness.config.json`: the setup writes it                  |
| `configuration-invalid` | 1    | It breaks its schema; `failures` holds one per field, its path a JSON Pointer |
| `unknown-function`      | 1    | `--function` names no function; the fix names every function                  |
| `scope-missing`         | 1    | `--scope` names a folder that holds no file of the project; `paths` holds it  |
| `usage`                 | 2    | The words of the call cannot be read; the fix is the usage of the command     |
| `unexpected`            | 1    | The command stopped on an error it does not handle; standard error says where |

## Keeping a failure while it is fixed

A failure a new convention brought is listed in the function's pending list,
`.fitness/pending/<characteristic>/<subcharacteristic>/<function>.json`, as `{ "rule": "<rule>", "path": "<path>" }`. A listed
failure is no failure of the run, which reminds of it in its notices; a listed entry that no longer fails is one, so the list only shrinks: remove
the entry the run reports fixed, in the commit that fixed it. A list that is missing, not JSON or
names another function's rule fails with `runner/read-pending-list/invalid-pending-list`.

**Never add an entry by hand**: only the setup adds one, for what a new convention finds, and it records
it in the copy. Every run reads every list, whatever `--scope`, `--changed` and `--function` say, and
fails with `runner/pending-growth/entry-added` on an entry the setup did not record: fix that failure,
then remove its entry. When a listed file or folder is renamed, name its new path in the entry: it takes
the place of the recorded one. `runner/pending-growth/record-missing` is a copy set up before the record:
run the setup again.

A rule whose input could not be read leaves the notice `the rule did not run: <path>, <problem>` on every
run, its failure listed or not: fix that failure first, since the rule judges nothing until then.
