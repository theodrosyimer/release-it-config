# AGENTS.md

This file MUST contain what is always true in this repository — every ruling the code and the
work follow, and how to do what every session does — and it MUST NOT contain the work not done
yet (`plan.md`'s), what a session leaves for the next (`handoff.md`'s), or history.

`@thyi/release-it-config`: the one-time setup that configures release-it in every one of the
owner's projects: a shared `.release-it.json`, and the command line a project uses,
`release-it-config project setup` (once), then `release-it-config package publish` (`pnpm release:first-publish`,
a first publish to npm by hand). What a project can do with it is its contract reference,
[docs/contract-reference.md](docs/contract-reference.md).

| What                                                                                          | Where                                                                                                                              |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The work not done yet, and its order                                                          | `plan.md`, local only                                                                                                              |
| What the last session left                                                                    | `handoff.md`, local only                                                                                                           |
| What a project can do with the setup, generated from the recorded contract                    | [docs/contract-reference.md](docs/contract-reference.md)                                                                           |
| The command line's blueprint: its slices and their scenarios                                  | [src/release/prd.json](src/release/prd.json)                                                                                       |
| The command line's words: its commands, options, answers and faults                           | [src/release/contracts/command-line.ts](src/release/contracts/command-line.ts)                                                     |
| The shared configuration                                                                      | [.release-it.json](.release-it.json), and the VS Code layer `targets/vscode-marketplace/`                                          |
| The owner's release and CI workflows, the baseline of every library and command line          | [templates/npm-registry/](templates/npm-registry/): `pnpm11+/release.yml`, `pnpm11+/vulnerability-fix.yml`, `pnpm11+-oxc/main.yml` |
| The older project templates' release setup (release-it 15, an npm token)                      | [templates/npm-token-release-it-15/](templates/npm-token-release-it-15/)                                                           |
| Which settings are shared, which differ by kind of project, and why                           | [docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)                                                         |
| A new npm package's first publish, and when to run `pnpm release:first-publish`, step by step | [docs/npm-first-publish-and-trusted-publisher.md](docs/npm-first-publish-and-trusted-publisher.md)                                 |
| How the contract is recorded and shown                                                        | claude-code's `rules/package-contract-and-its-reference.md`, through `@thyi/contract`                                              |

## How the command line is built

- **Its blueprint is `src/release/prd.json`**, in the prd skill's format, built as
  `renovate-config`'s and `@thyi/contract`'s are: a behavior change starts there, then its scenario
  test; validate with `node ~/.claude/skills/dev__prd/bin/prd.ts spec validate src/release/prd.json`.
- **Each scenario runs as a test**, named
  `describe('<slice id>') > describe('Scenario: <scenario>')`, its Given written as files in a
  scratch project (`scratch-project.fixture.ts`) with real git, its When run through the handler
  with the real disk and `NpmRegistryFake`.
- **The code is laid out as claude-code's `rules/code-architecture.md` says**, the module being
  `src/release/`: `contracts/` (the public contract), `domain/` (what several slices share: the
  ports, package.json's and the workspace's reading, the npm steps in `npm-publisher.ts`),
  `infrastructure/` (the disk, git, npm, the pnpm workspace), `shared/` (what both setups do: the CI
  workflow they write, the project's workflows and documents they read, what they both refuse; no
  slice imports another's files), `slices/set-up-project/`,
  `slices/set-up-ci-alone/`, `slices/publish-to-npm/`, `slices/stamp-skills/` and `slices/fix-vulnerabilities/`; `src/cli.ts` is the
  command line, `src/index.ts` the contract only.
- **The command line runs as npm publishes it**: `pnpm pack` and `pnpm publish` leave
  `packageManager` and `prepare` out of the package.json they write (pnpm 12.11.2), so the setup's
  own pnpm reaches the published package as `package-manager.txt`, which the `prepack` script
  writes. One scenario builds, packs and runs the packed `dist/cli.js`
  (`src/cli.integration.test.ts`): a test run from `src/` reads the source package.json and
  cannot see a field the pack drops.
- **npm is never called by a test**: publishing and `npm trust` change the owner's packages, and
  the command line asks nothing of npm outside a terminal.
- **The contract is recorded**: after a deliberate change of `src/release/contracts/`, run
  `pnpm contract:record`, then `contract reference generate` writes `docs/contract-reference.md`; the
  stability test fails on a change nobody recorded. The pre-commit hook runs `pnpm exec contract
  reference generate --staged`, which writes and stages the page, then `contract reference check`, which the
  CI workflow runs too. `contract project setup`'s workflow, which regenerates the page on a Renovate
  branch, is not here and nothing needs it: its GitHub App is optional.
- **The command line is described once, with `@thyi/command-line`**: `defineCommandLine` makes each
  command's usage from its options, and `answerCommandLine` reads a run's words from that same
  definition and prints its answer: one line of JSON, `{ "error": { code, problem, fix } }` for a
  refusal, or lines for a person with `--text`. No usage is written by hand. What a command does beyond that is
  `COMMAND_LINE.inDetail`. `@thyi/command-line` is a dependency, since the published command runs it;
  `@thyi/contract`, which only records and checks the contract, is a development one.
- **The published package.json names only files the package ships**: `publishConfig` holds
  `exports` and `imports` naming `dist/` alone, which pnpm writes in place of the ones naming
  `src/` under `@repo/source`; a test reads them from the packed package.

## Commands

From the repository's root: `pnpm install`, `pnpm check` (types, unit tests, integration tests), `pnpm build` (to
`dist/`, the published form), `pnpm format:check` and `pnpm lint:check` (`pnpm format` and
`pnpm lint` fix); the repository formats and lints with `@thyi/oxc-config`'s presets, set up by
`oxc-config project setup` (`oxfmt.config.ts`, `oxlint.config.ts`). The command sets up the folder it runs in, so run it
in the project, never here:
`node --conditions=@repo/source ~/dev/projects/personal/release-it-config/src/cli.ts project setup`
(`package publish` likewise). This repository publishes by hand with its own
`pnpm release:first-publish`, which builds, then runs `node dist/cli.js package publish --text`. The
pre-commit hook runs the contract check, the format check and test-config's `pnpm verify:pre-commit`
(types, lint, unit tests, and the mutation tests of what changed). The integration tests, nearly
all of this repository's tests, run in CI: run `pnpm check` before a push. With
`TEST_COMPILED_OUTPUT=1` after a `pnpm build`, the tests run on `dist/`, as CI runs them. `templates/` is kept out of the format:
its files are the owner's baseline, changed only by the owner's word.

## Always true

### This repository

- **This repository is the source of truth of every project's release setup.** Its command writes the
  release configuration and the workflows into each project; no other repository holds them.
- **It is public and publishes `@thyi/release-it-config` to npm.** Every project's CI installs it from
  there.
- **It runs the CI and release workflows its setup writes.** Never edit `.github/workflows/main.yml`,
  `release.yml` or `vulnerability-fix.yml` by hand: after a change of a template or of the setup, run
  `pnpm test:integration src/architecture/own-workflows.integration.test.ts --update`, which writes them
  again. Without it, those tests fail.
- **Never run the setup here.** It would replace the shared `.release-it.json` with one extending it.
- **Never add a `skills/` folder here.** This repository extends nothing and does not link its own
  command, so that folder would stop its release.
- **Its fitness functions are fitness's setup's.** Never edit `packages/fitness`; `fitness.config.json`
  and `fitness/pending/` are this project's. `pnpm test:architecture` runs them, as the pre-commit gate
  and the CI do. The test-names function holds every scenario of `src/release/prd.json` to a test under
  `describe('<slice id>')` > `describe('Scenario: <scenario>')`.

### What the setup is for

- **This setup gives a library or a tool its whole pipeline, CI and release**: a package released to
  npm, to GitHub Packages, as a GitHub release, to the VS Code Marketplace or to Verdaccio. A project
  that is not released gets its CI alone from it, with `--ci-only`.
- **A deployed application never uses it, nor release-it.** Its CI and CD are deploy-platform's
  pipeline setup's.
- **Every type of release is a feature of this command line**, recorded in its contract.
- **Every release configuration makes at least a GitHub release.** A project set up with `--ci-only` has
  no release configuration at all.
- **Projects use trunk-based development, with no pull requests.** The release workflow pushes its
  release commit and tag to `main` with its own token, which no branch protection rule stands in the way
  of.

### Publishing

- **Publishing is opt-in, per project, named on every run.** Only `--target npm` or `--target
  github-packages` makes a project publish; with no `--target` the setup makes the GitHub release alone.
  A project that publishes today is refused, writing nothing, until `--target` names its publishing
  target, to keep it, or `github-release`, to stop it. The contract reference says so.
- **`private` follows the target, for a single package.** `--target npm` and `github-packages` remove it,
  `github-release` leaves it as it is, and `github-release --private` sets it. A package that stops
  publishing stays public, and the answer's fix asks the user first. In a monorepo it is never changed,
  and `--private` is refused.
- **GitHub Packages publishes the private tools**, with the release workflow's own `GITHUB_TOKEN`
  (`packages: write`), a package scoped to its repository's owner (`@theodrosyimer/...`), and no first
  publish by hand.
- **Every project that publishes to npm can publish by hand with `pnpm release:first-publish`.** The
  setup writes it, running `release-it-config package publish`; `release` stays release-it, which the
  release workflow runs. When to run it: read `docs/npm-first-publish-and-trusted-publisher.md`, "When to
  run it, step by step".
- **A monorepo's packages share one version, the root's.** Opted in to npm, every workspace package that
  is not private publishes at that version with `pnpm -r publish`; one tag and one changelog for the
  repository. Read the workspace from `pnpm-workspace.yaml`, never with `pnpm ls -r`, which writes a
  `pnpm-lock.yaml` when it runs from inside Vitest.
- **A version shows on npm about two minutes after its `Publish` step**, its tarball later than its
  metadata. The proof that a release published is the step's log line, `✅ Published package
  <package>@<version>`, from `gh run view <run-id> --repo <owner>/<repo> --log`. Never report, nor ask
  about, an `ERR_PNPM_NO_MATCHING_VERSION` or an `ERR_PNPM_TARBALL_HTTP_STATUS` in the minutes after it:
  wait in the background until `pnpm dlx` installs it, then go on.

### The release

- **Never write the release workflow anew.** It starts as the npm-registry release workflows of
  `templates/npm-registry/`, and an npm package's keeps every practice they hold.
- **Every project gets its release workflow from the setup.** Releases run only in CI, and npm's trusted
  publishing accepts a publish only from the workflow file named on npmjs.com. Read
  `docs/settings-by-kind-of-project.md`, "Where a release can go".
- **A release only when a consumer gets something new.** A `feat`, `fix`, `perf`, `revert` or breaking
  change cuts one; the commit types carry their `effect`, and the release workflow publishes only when
  release-it cut a release. Read `docs/settings-by-kind-of-project.md`, "When a release is cut".
- **The release's commit types are oxc-config's commitlint preset's** (`COMMIT_TYPES` in
  `@thyi/oxc-config/commitlint`), in its order. A scenario test compares `.release-it.json`'s types with
  that list.
- **Never set `git.tagName`.** Each project keeps the form its tags have; a form its tags lack makes the
  changelog repeat every past release. Read `docs/settings-by-kind-of-project.md`, "Which version a
  release starts from, and the form of its tag".
- **No `echo` hook and no `git pull`.** release-it prints each step itself, and `git pull` in CI merges
  commits the triggering CI run never checked. A hook stays only when it does work for its target
  (`pnpm package`, `vsce publish`) or is the project's own check.
- **A project extends the shared configuration from the installed package**, at an exact version Renovate
  updates, never a copy. Its first `before:init` hook stops a release whose shared configuration is not
  installed, since release-it skips an `extends` it cannot read.
- **A skill a package ships carries its package's version.** The shared `.release-it.json`'s `after:bump`
  runs `release-it-config skill stamp ${version}` in every project that has a `skills/` folder, so
  Renovate's update of this package brings it with no new setup run. Keep the command's bare name there:
  `pnpm release` puts `node_modules/.bin` on the path, and `pnpm exec` could install first, since the bump
  has just changed `package.json`.

### The CI

- **A CI workflow is required to add release-it to a project**: the release runs only after it passes on
  `main`. A project with none gets one written from `templates/npm-registry/pnpm11+-oxc/main.yml`, its
  first line marking it as the setup's, so a later run writes it again; a CI workflow without that line
  is the project's own and kept.
- **A monorepo's CI is the same template**: the same jobs and budgets, its steps changed by
  `monorepo-ci-workflow.ts` alone. turbo runs the tests with `--only`, or it builds again, and
  `--env-mode=loose`, or the packages never get `TEST_COMPILED_OUTPUT` and test their source in silence.
  Every package's `dist` travels in one archive (`compiled-output-archive.ts`), and each mutating package
  has its own job, listed when the setup runs.
- **The CI and release templates are the baseline of every library and command line released from
  here.** They follow every rule of deploy-platform's pipeline that holds for a project with no
  deployment (read `infra/pipeline/AGENTS.md` there, the CD security stage map), and every security
  practice in them stays: `permissions: {}` for each workflow and the least a job needs, actions and tools
  pinned to a commit or a checksum, no credential kept by a checkout that pushes nothing, no expression
  of the event in a `run` script.
- **Check a change to either template with zizmor before it is committed** (`uvx zizmor==<version>
  --offline`, the version the CI template pins), on the template and on every release workflow the setup
  writes from it.
- **Built once, tested, then published.** In the CI the setup writes, `compile` builds the package once;
  the unit, integration and end-to-end tests run on that output (`TEST_COMPILED_OUTPUT`,
  `@thyi/test-config`'s `COMPILED_OUTPUT`), and the release publishes the same files, downloaded from the
  run. The mutation tests and a React package's component tests run on the source, and so does every test
  of a package with no build, whose source is what it ships.
- **The CI runs once for a commit**: on a push to `main`, or in its pull request, never on both. In a
  private repository GitHub Actions is paid by the minute, each job rounded up, and Renovate rebases every
  open pull request at each push to `main`: push there once, with everything ready.
- **A push to `main` that changes documents alone runs no CI**: `docs/`, `plan.md`, `handoff.md` and
  `AGENTS.md`, but for what a check reads or `files` publishes, and never a `docs/` that holds a package.
  Both workflows take the list from `checked-documents.ts`: the release goes ahead when documents alone
  followed the tested commit, since no CI run of theirs will start it.
- **Every entry of that list is the plain path of a file or a folder, never a pattern.** GitHub and git
  read `*`, `**`, `?` and `+` differently, and one test commits each of some forty hostile paths to hold
  the two workflows to the same answer.
- **A project that keeps its own CI gets no list of documents**: its release takes the tested commit
  alone. A pull request always runs the CI, because Renovate merges on its checks. What a skipped document
  breaks shows at the next push that runs, so the pre-commit hook holds it first.
- **A project's own check is its `check:own` script**, which the CI template runs; never add a step to a
  workflow the setup writes.
- **CI installs with `pnpm ci`, never `pnpm install --frozen-lockfile`.** The setup rewrites the project's
  workflows so.
- **A project runs the latest pnpm.** The setup moves an older or missing `packageManager` to its own,
  which Renovate keeps at pnpm's latest, and keeps a newer one; `pnpm ci` does not run on pnpm 10
  (`ERR_PNPM_CI_NOT_IMPLEMENTED`).

### The CI of a project that is not released

- **`--ci-only` writes `main.yml` and `vulnerability-fix.yml`**, as a released project gets them, and
  nothing of a release. It is named on every run: with neither `--ci-only` nor `--target` the run is
  refused, so such a project never starts to release by accident.
- **What it did not write is replaced or removed only on the owner's yes**: a CI workflow of the
  project's own, a `vulnerability-fix.yml` of its own, each workflow that releases it, and what the project
  added to its release. The run is refused as `destructive-action`, writing nothing, until
  `--allow-destructive <path>` names each one. Without `--ci-only`, the project's CI is kept, the release
  runs after it, and `--allow-destructive` is refused.
- **Once those workflows are allowed, what the setup wrote of the release goes with no further question**:
  `.release-it.json`, the release scripts, release-it and its changelog plugin, the GitHub Packages
  registry. What tells what was released stays: `CHANGELOG.md`, its entry in the formatter, the tags,
  `files`, `repository`, `homepage` and `bugs`.
- **A `vulnerability-fix.yml` is the setup's when it starts with a first line the setup writes**
  (`src/release/shared/vulnerability-fix-workflow.ts`): it is written again from the template. Any other is
  the project's own: `--ci-only` asks for it, and a run without `--ci-only` refuses it. When the template's
  first line changes, add the new one there and keep the old one.
- **A workflow that releases the project is found by the commands its steps run**, whatever its name
  (`src/release/slices/set-up-ci-alone/release-command.ts`): `pnpm release`, release-it, a package
  manager's `publish`, `vsce publish`, `gh release create`. A comment, a step's name or a quoted text is no
  command. `release.yml` is one whatever it runs.

### What other tools own

- **A project's test scripts are `@thyi/test-config`'s.** The CI workflow this setup writes runs the
  script names test-config's contract lists for a library, read from that exported list in the copy the
  project installs, never a dependency of this package: its entry loads Vitest, 77 MB a `pnpm dlx` would
  download to read a list. This setup never runs test-config's setup: a project that installs none, or
  lacks a script, is a refusal naming the fix, test-config's `SETUP_COMMAND` or oxc-config's setup.
  `@thyi/test-config` is a development dependency here, for the tests alone.
- **A project's git hooks are `@thyi/oxc-config`'s setup's.** This setup writes no hook, no commitlint
  configuration and no `prepare`, and leaves the ones its versions before 2.0.0 wrote for `oxc-config
  project setup` to replace.
- **Dependency updates are Renovate's, never a session's**, a security alert GitHub reports on a push
  included.
- **A vulnerability Renovate cannot fix is the daily workflow's.** Renovate fixes one whose fix a parent's
  range holds, or a newer parent; `release-it-config vulnerability fix` overrides the others. `main` only
  moves to a commit the CI passed, and `GITHUB_TOKEN` is enough for it, with no GitHub App: it starts the
  CI through `workflow_dispatch`, which the CI template takes for that.
- **The daily fix leaves a direct dependency to Renovate, and never overrides what the project ships**: an
  override does not reach who installs it and would only close GitHub's alert. The overrides it wrote are
  listed in `.github/vulnerability-overrides.json`; any other is the owner's, never touched.
- **npq only when a new package is chosen by name**: `NPQ_PKG_MGR=pnpm npq-hero add -D <package> <
  /dev/null` for a package a session adds by name, where its typosquatting, vulnerability and deprecation
  checks matter; `command pnpm install` for exact versions already written, such as the development
  dependencies the setup writes. pnpm 11 and later block the rest for the whole tree, transitive
  dependencies included (`minimumReleaseAge` 1440, `strictDepBuilds` and `blockExoticSubdeps`, on by
  default).
