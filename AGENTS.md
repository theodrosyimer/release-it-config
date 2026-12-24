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
  `src/release/`: `contracts/` (the public contract), `domain/` (what both slices share: the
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
  refusal, or lines for a person with `--text` (owner, 2026-12-22). No usage is written by hand. What a command does beyond that is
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

- **This repository runs the CI and release workflows its setup writes** (owner, 2026-12-22: "move
  release-it-config itself onto the new workflow"): `.github/workflows/main.yml`, `release.yml` and `vulnerability-fix.yml`
  are never edited by hand. After a change of a template or of the setup,
  `pnpm test:integration src/architecture/own-workflows.integration.test.ts --update` writes them
  again; without it, those tests fail. The setup itself never runs here: it would replace the
  shared `.release-it.json` with one extending it.
- **This repository is the source of truth of every project's release setup** (owner,
  2026-12-10): its setup script writes the release configuration and the release workflow into
  each project, and the templates repository holds none of them (moved here in templates'
  `619a175`, 2026-12-10).
- **The release workflow is never written anew**: it starts as the owner's npm-registry release
  workflows in `templates/npm-registry/` (owner, 2026-12-10: "dont invent the release workflow
  you have my config to take from"), and an npm package's publishes to the npm registry, with
  every practice the template holds ("npm publishing using all the best practices from the
  template").
- **This repository is public and publishes `@thyi/release-it-config` to npm** (owner,
  2026-12-10): every project's CI installs it from there.
- **Publishing is opt-in, per project, named on every run** (owner, 2026-12-10: "we must make
  opt-in the fact to publish to npm for each project that use the cli so there is no surprise";
  2026-12-21, replacing "a later run keeps it"): only `--target npm` or `--target github-packages`
  makes a project publish; with no `--target` the setup makes the GitHub release alone, and a
  project that publishes today is refused, writing nothing, until `--target` names what to do:
  its publishing target to keep it, `--target github-release` to stop it; the contract reference
  says so (owner: "and document in the contract documentation").
- **`private` follows the target, for a single package** (owner, 2026-12-23): `--target npm` and
  `github-packages` remove it, `github-release` leaves it as it is, and `github-release --private` sets
  it. A package that stops publishing stays public, and the answer's fix asks the user first. In a
  monorepo it is never changed, and `--private` is refused.
- **GitHub Packages publishes the owner's private tools** (owner, 2026-12-20): `--target
  github-packages` publishes to `npm.pkg.github.com` with the release workflow's own
  `GITHUB_TOKEN` (`packages: write`), a package scoped to its repository's owner
  (`@theodrosyimer/...`), with no first publish by hand.
- **Every project that publishes to npm can publish by hand with `pnpm release:first-publish`**
  (owner, 2026-12-10: "make the script setup add the release script in package.json so that i
  can publish manually ... so that every project has it"): the setup writes it, running
  `release-it-config package publish`; `release` stays release-it, which the release workflow runs. When
  in the process to run it is documented step by step (owner: "the process step by step demands
  it"): `docs/npm-first-publish-and-trusted-publisher.md`, "When to run it, step by step".
- **A monorepo's packages share one version, the root's** (owner, 2026-12-10: "One version for
  all"): opted in to npm, every workspace package that is not private publishes at that version
  with `pnpm -r publish`; one tag and one changelog for the repository. The workspace is read
  from `pnpm-workspace.yaml`, never with `pnpm ls -r`, which wrote a `pnpm-lock.yaml` when run
  from inside vitest.
- **This setup gives a library, tools its whole pipeline, CI and release** (owner, 2026-12-11:
  "grow release-it-config"; 2026-12-12: "as release-it only manage libraries/cli tools … this is
  its setup script that must initialize a project needing a workflow"): a package released to
  npm, as a GitHub release, to the VS Code Marketplace or to Verdaccio. A project that is not released
  gets its CI alone from it, with `--ci-only` (below). A deployed application's
  CI and CD are deploy-platform's pipeline setup's, never this one's, and an application uses no
  release-it.
- **A CI workflow is required to add release-it to a project** (owner, 2026-12-10: "a CI is
  required to add release-it to a project"): the release runs only after the project's CI
  workflow passes on `main`. A project with none gets one written from
  `templates/npm-registry/pnpm11+-oxc/main.yml`, its first line marking it as the setup's, so a
  later run writes it again; a CI workflow without that line is the project's own and kept.
- **A monorepo's CI is the same template** (owner, 2026-12-22): the same jobs and budgets, its steps
  changed by `monorepo-ci-workflow.ts` alone. turbo runs the tests with `--only`, or it builds again,
  and `--env-mode=loose`, or the packages never get `TEST_COMPILED_OUTPUT` and test their source in
  silence. Every package's `dist` travels in one archive (`compiled-output-archive.ts`), and each
  mutating package has its own job, listed when the setup runs.
- **This project's fitness functions are fitness's setup's** (owner, 2026-12-23): `packages/fitness`
  is its copy, never edited here; `fitness.config.json` and `fitness/pending/` are this project's.
  `pnpm test:architecture` runs them, the pre-commit gate and the CI too. Its test-names function
  holds every scenario of `src/release/prd.json` to a test under `describe('<slice id>')` >
  `describe('Scenario: <scenario>')`.
- **A project's test scripts are `@thyi/test-config`'s** (owner, 2026-12-19): the CI workflow
  this setup writes runs the script names test-config's contract lists for a library, read from
  that exported list in the copy the project installs (owner, 2026-12-21), never a dependency of
  this package: its entry loads Vitest, 77 MB a `pnpm dlx` would download to read a list. This
  setup never runs test-config's setup: a project that installs none, or lacks a script, is a
  refusal naming the fix, test-config's `SETUP_COMMAND` (`pnpm dlx @thyi/test-config project
  setup`) or oxc-config's setup. `@thyi/test-config` is a development dependency here, for the
  tests alone.
- **The owner's projects use trunk-based development, with no pull requests** (owner,
  2026-12-10: "i dont use pr for my projects", "i use trunk-based development"): the release
  workflow pushes its release commit and tag to `main` with its own token, which no branch
  protection rule stands in the way of.
- **The CI and release templates are the baseline of every library and command line the owner
  releases** (owner, 2026-12-21: "this will be used as the baseline for all my libraries/clis i
  release"): they follow every rule of deploy-platform's pipeline that holds for a project with no
  deployment (`infra/pipeline/AGENTS.md`, the CD security stage map), and every security practice
  in them stays: `permissions: {}` for each workflow and the least a job needs, actions and tools
  pinned to a commit or a checksum, no credential kept by a checkout that pushes nothing, no
  expression of the event in a `run` script. A change to either is checked with zizmor
  (`uvx zizmor==<version> --offline`, the version the CI template pins) on the template and on
  every release workflow the setup writes from it, before it is committed.
- **Built once, tested, then published** (owner, 2026-12-22: "my build once rule"): in the CI the
  setup writes, `compile` builds the package once; the unit, integration and end-to-end tests run
  on that output (`TEST_COMPILED_OUTPUT`, `@thyi/test-config`'s `COMPILED_OUTPUT`), and the release
  publishes the same files, downloaded from the run. The mutation tests and a React package's
  component tests run on the source, and so does every test of a package with no build, whose
  source is what it ships.
- **The CI runs once for a commit** (owner, 2026-12-22): on a push to `main`, or in its pull request,
  never on both. In a private repository GitHub Actions is paid by the minute, each job rounded up, and
  Renovate rebases every open pull request at each push to `main`: push there once, with everything
  ready.
- **A push to `main` that changes documents alone runs no CI** (owner, 2026-12-22): `docs/`, `plan.md`,
  `handoff.md` and `AGENTS.md`, but for what a check reads or `files` publishes, and never a `docs/`
  that holds a package. Both workflows take the list from `checked-documents.ts`: the release goes
  ahead when documents alone followed the tested commit, since no CI run of theirs will start it.
  Every entry is the plain path of a file or a folder, never a pattern: GitHub and git read `*`,
  `**`, `?` and `+` differently, and one test commits each of some forty hostile paths to hold the
  two workflows to the same answer. A project that keeps its own CI gets no list: its release takes
  the tested commit alone. A pull request always runs, because Renovate merges
  on its checks. What a skipped document breaks, its format or a test that reads it, shows at the next
  push that runs, so the pre-commit hook holds it first.
- **Every project gets its release workflow from the setup**: releases run only in CI, and npm's
  trusted publishing accepts a publish only from the workflow file named on npmjs.com (owner,
  2026-12-10, on `docs/settings-by-kind-of-project.md`, "Where a release can go").
- **Every type of release is set up from here, each one a feature of the setup script's command
  line, recorded in its contract** (owner, 2026-12-10: "there are multiple type of release and i
  want to set them up all from here so in the cli the contract can add these new feature").
- **Every project's configuration makes at least a GitHub release** (owner, 2026-12-10: "all
  config have at least the github release"). A project set up with `--ci-only` has no release
  configuration at all.
- **A project that is not released gets its CI alone, with `--ci-only`** (owner, 2026-12-24):
  `main.yml` and `vulnerability-fix.yml`, as a released project gets them, and nothing of a release.
  It is named on every run: with neither `--ci-only` nor `--target` the run is refused, so such a
  project never starts to release by accident; a project with a `release.yml` is refused `--ci-only`.
- **With `--ci-only`, a workflow the project wrote is replaced only on the owner's yes**: its CI, or the
  one where `vulnerability-fix.yml` goes. The run is refused as `destructive-action`, writing nothing,
  until `--allow-destructive <path>` names each one. Without `--ci-only`, its CI is kept, the release
  runs after it, and `--allow-destructive` is refused.
- **A `vulnerability-fix.yml` is the setup's when it does what the template does**, its action digests
  left out (`src/release/slices/set-up-ci-alone/replaced-workflows.ts`).
- **No `git.tagName`** (owner, 2026-12-10): each project keeps the form its tags have; a form its
  tags lack makes the changelog repeat every past release (measured:
  `docs/settings-by-kind-of-project.md`, "Which version a release starts from").
- **A skill a package ships carries its package's version** (owner, 2026-12-20, 2026-12-22: "so
  that skills follow the package version"): the shared `.release-it.json`'s `after:bump` runs
  `release-it-config skill stamp ${version}` in every project that has a `skills/` folder, so
  Renovate's update of this package brings it with no new setup run. release-it runs a project's own
  `after:bump` too, before the shared one (measured with 21.1.3, 2026-12-22). The command is the
  bare name: `pnpm release` puts `node_modules/.bin` on the path, and `pnpm exec` could install
  first, since the bump has just changed `package.json`. This repository extends nothing and does
  not link its own command, so a `skills/` folder here would stop its release.
- **A release only when a consumer gets something new**: a `feat`, `fix`, `perf`, `revert` or a
  breaking change cuts one; the commit types carry their `effect`, and the release workflow
  publishes only when release-it cut a release (`docs/settings-by-kind-of-project.md`, "When a
  release is cut").
- **No `echo` hook and no `git pull`** (owner, 2026-12-10): release-it prints each step itself,
  and `git pull` in CI merges commits the triggering CI run never checked. A hook stays only when
  it does work for its target (`pnpm package`, `vsce publish`) or is the project's own check.
- **A published version shows on npm about two minutes after its `Publish` step** (owner,
  2026-12-10: "more like 2 min"; measured: 1.0.1's step logged `✅ Published package
  @thyi/release-it-config@1.0.1` at 08:04:11Z, and `npm view` still answered `latest: 1.0.0` at
  08:06:13Z). The proof that a release published is that log line, from
  `gh run view <run-id> --repo <owner>/<repo> --log`; a `npm view` or `pnpm dlx <package>@<version>`
  answering `ERR_PNPM_NO_MATCHING_VERSION` in the minutes after it is the delay, never a failure
  to report or to ask the owner about: wait in the background until `pnpm dlx` installs it, then
  go on. The tarball comes later than the metadata: once `npm view` listed `latest: 1.0.1`,
  `pnpm dlx` still answered `ERR_PNPM_TARBALL_HTTP_STATUS`, a 404 for the `.tgz`, the same delay.
- **npq only when a new package is chosen by name** (owner, 2026-12-10, "yes", replacing "every
  install goes through npq" of the same day): `NPQ_PKG_MGR=pnpm npq-hero add -D <package> <
  /dev/null` for a package a session adds by name, where its typosquatting, vulnerability and
  deprecation checks matter; `command pnpm install` for exact versions already written, such as
  the three development dependencies the setup writes. pnpm 11 and later block the rest for the
  whole tree, transitive dependencies included (pnpm.io/blog/releases/11.0: `minimumReleaseAge`
  1440, `strictDepBuilds` and `blockExoticSubdeps` on by default).
- **A project's git hooks are `@thyi/oxc-config`'s setup's, never this one's** (owner,
  2026-12-11: a deployed application never runs this setup, and every project runs oxc-config's):
  this setup writes no hook, no commitlint configuration and no `prepare`, and leaves the ones its
  versions before 2.0.0 wrote for `oxc-config project setup` to replace.
- **The release's commit types are oxc-config's commitlint preset's** (`COMMIT_TYPES` in
  `@thyi/oxc-config/commitlint`), in its order, so a type commitlint allows is one the release
  knows: `feat`, `fix`, `perf` and `revert` cut a release, the others never do. A scenario test
  compares `.release-it.json`'s types with that list.
- **Dependency updates are Renovate's, never a session's** (owner, 2026-12-10: "dont bother
  with that it's the job of renovate!"), a security alert GitHub reports on a push included.
- **A vulnerability Renovate cannot fix is the daily workflow's** (owner, 2026-12-17: "i want to work
  for transitive dependencies too", "this must remove the overrides!"; 2026-12-22): Renovate fixes one
  whose fix a parent's range holds, or a newer parent; `release-it-config vulnerability fix` overrides
  the others. `main` only moves to a commit the CI passed, and `GITHUB_TOKEN` is enough for it, with no
  GitHub App: it starts the CI through `workflow_dispatch`, which my CI template takes for that.
  A direct dependency is left to Renovate, and what the project ships is never overridden, since an
  override does not reach who installs it and would only close GitHub's alert. The overrides it wrote
  are listed in `.github/vulnerability-overrides.json`; any other is the owner's, never touched.
- **A project's own check is its `check:own` script** (owner, 2026-12-22), which the CI template runs;
  never a step added to a workflow the setup writes.
- **CI installs with `pnpm ci`, never `pnpm install --frozen-lockfile`** (owner, 2026-12-10:
  "use pnpm ci instead off pnpm install --frozen..."): the setup rewrites the project's workflows
  so.
- **A project runs the latest pnpm** (owner, 2026-12-10: "use the latest version of pnpm"): the
  setup moves an older or missing `packageManager` to its own, which Renovate keeps at pnpm's
  latest, and keeps a newer one; `pnpm ci` does not run on pnpm 10 (pnpm 10.33.0 answered
  `ERR_PNPM_CI_NOT_IMPLEMENTED`).
- **A project extends the shared configuration from the installed package**, at an exact version
  Renovate updates, never a copy; its first `before:init` hook stops a release whose shared
  configuration is not installed, since release-it skips an `extends` it cannot read (measured:
  the run stopped with no commit and no tag).
