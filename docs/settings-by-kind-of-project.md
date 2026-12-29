# Why each release setting is as it is

This page explains the settings of my shared `.release-it.json`, and what changes with the kind of
project. I measured everything here on 2026-12-10, in my own projects and in release-it's source, so
the versions and tags below are of that day. The commands behind each measurement are at the end, in
"How I measured this".

## The short version

- A release happens only when a commit gives its users something new.
- Every project I release gets a GitHub release. Publishing anywhere else is added on top.
- CI publishes, never my machine, except [a package's first publish to
  npm](../../release-it-config-setup/docs/npm-first-publish-and-trusted-publisher.md).
- I never set `git.tagName`: each project keeps the form of its existing tags.
- pnpm alone writes the version, in every `package.json` of the project, before the release commit.

## When a release is cut

| Commits since the last tag                              | What happens                                      |
| ------------------------------------------------------- | ------------------------------------------------- |
| `feat`, `fix`, `perf`, `revert`, or any breaking change | a release                                         |
| `docs`, `style`, `refactor`                             | no release; they show in the next one's changelog |
| `chore`, `test`, `build`, `ci`                          | no release, and never in the changelog            |

With nothing to release, release-it prints `No new version to release` and exits 0.

Each commit type decides this with its `effect`: `bump`, `changelog` or `hidden`
(conventional-changelog-conventionalcommits 10.4.0, `src/whatBump.js`). A type with no `effect`
makes a release. My old configurations used `hidden: true`, which is no longer read, so every
commit made one, even a dependency update.

I compared both with a dry run after the tag `1.0.0` (release-it 21.0.2,
`@release-it/conventional-changelog` 12.0.0):

| Commits since the tag          | With `hidden: true` (the copies)                   | With `effect` (this configuration) |
| ------------------------------ | -------------------------------------------------- | ---------------------------------- |
| `chore(deps): update renovate` | `1.0.1`, its line in the changelog with no section | none                               |
| `test: …`, `ci: …`, `build: …` | `1.0.1`                                            | none                               |
| `docs: a typo`                 | `1.0.1`                                            | none                               |
| `refactor: …`, `style: …`      | `1.0.1`                                            | none                               |
| `fix(deps): update zod`        | `1.0.1`                                            | `1.0.1`                            |
| `docs: a typo`, `feat: a flag` | `1.1.0`                                            | `1.1.0`, the `docs` line included  |
| `chore!: drop node 22`         | `2.0.0`                                            | `2.0.0`                            |

**Renovate's updates follow the same rule.** It writes `fix` for an update of `dependencies`, which
makes a release, and `chore` for every other update, a development tool included, which makes none
(`:semanticPrefixFixDepsChoreOthers`, in `config:recommended`, renovate 45.16.3). An entry of a pnpm
catalog is always a `chore`, whatever it holds (its dependency type is `pnpm.catalog.default`).

**The workflow publishes only after a release.** Its release step reports `cut=true` when release-it
made a commit, and `Publish` runs only then. Without this, `pnpm publish`
would send a version the registry already has, and fail. I checked it in a scratch repository: a
`chore(deps)` commit made no tag and no output, a `fix(deps)` commit made the tag `1.0.1`,
`package.json` at `1.0.1`, and `cut=true`.

**A package is published with its provenance, or not at all.** Provenance is npm's signed proof of
the repository and the commit a package was built from. In a public repository the workflow asks for
it (`--provenance`), so when pnpm cannot make it, the publish stops and nothing reaches npm. Without
the flag, pnpm only warns, then publishes. npm makes none for a private repository
([npm's page](https://docs.npmjs.com/trusted-publishers)), so there the workflow leaves the flag out
and says so. It reads the repository's visibility at each release: once public, the next release has
its provenance. I measured both on 2026-12-22 with pnpm 12.11.2 and 12.30.1, against a local registry.

## Which version a release starts from, and the form of its tag

- **It starts from the latest tag**, since release-it does not handle npm (`npm: false`).
- **A project with no tag starts from its `package.json`.** The shared `before:init` hook then gives its
  first commit a tag of that version, in the clone alone: it is never pushed. A `package.json` with no
  version stops the release there. A preview (`pnpm release:dry`) runs no hook that writes, so before
  the first release it says 0.1.0, whatever the first release will be.
- **The setup refuses a `package.json` that is not at the latest tag's version**, since a release is
  published by the version `package.json` holds.
- **With no `git.tagName`, a new tag looks like the last one**: `v1.2.0` if the tags start with `v`,
  `1.2.0` otherwise. A project with no tag gets the form without `v`.
- **Setting a form the tags do not have breaks the changelog**: it repeats every past release. With
  `npm: false`, the version even restarts at `0.0.1`.
- **Every tag must be a version**, because release-it reads any tag (`--match=*`). None of the 165
  tags of my six projects is anything else.

I measured each case with a dry run, in a scratch repository holding `1.0.0` (`feat!`), `1.1.0`
(`feat`), then one `fix` commit (same versions as above):

| `package.json` | Tags     | `npm`              | `git.tagName` | Started from | Next version and tag | Changelog                             |
| -------------- | -------- | ------------------ | ------------- | ------------ | -------------------- | ------------------------------------- |
| `1.1.0`        | `1.1.0`  | `{publish: false}` | none          | `1.1.0`      | `1.1.1`, `1.1.1`     | the `fix` alone                       |
| `0.0.0`        | `1.1.0`  | `{publish: false}` | none          | `0.0.0`      | `0.0.1`, `0.0.1`     | the `fix` alone                       |
| `1.1.0`        | `v1.1.0` | `{publish: false}` | none          | `1.1.0`      | `1.1.1`, `v1.1.1`    | the `fix` alone                       |
| `1.1.0`        | `1.1.0`  | `{publish: false}` | `v${version}` | `1.1.0`      | `1.1.1`, `v1.1.1`    | every release again, `1.0.0` included |
| `1.1.0`        | `v1.1.0` | `{publish: false}` | `${version}`  | `1.1.0`      | `1.1.1`, `1.1.1`     | the `fix` alone                       |
| `0.0.0`        | `v1.1.0` | `false`            | none          | `1.1.0`      | `1.1.1`, `v1.1.1`    | the `fix` alone                       |
| `0.0.0`        | `1.1.0`  | `false`            | `v${version}` | `0.0.0`      | `0.0.1`, `v0.0.1`    | every release again                   |

In release-it's source: it asks its plugins for the last version, first the external ones
(`@release-it/conventional-changelog` gives none), then `npm`, `git`, `github`, `version`, and
starts from `0.0.0` when none answers (`lib/plugin/factory.js`, `pluginNames`; `lib/index.js`, line
62, `reduceUntil`). With no `git.tagName`, it finds the latest tag with `git describe --tags
--match=*`, and `tagTemplate` in `lib/plugin/GitBase.js` gives the new one its form. The size of the
bump comes from the commits since the latest tag.

## Where a release can go

| Target                            | Used by                                  | Runs on                                                                                   |
| --------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| GitHub release                    | every project I release                  | release-it's `github` plugin, with the workflow's `GITHUB_TOKEN`                          |
| npm's public registry             | oxc-config, eslint-config, webcapt       | the release workflow's `pnpm publish`, through OIDC trusted publishing                    |
| VS Code Marketplace               | claude-code-schemas, one-dark-pro-custom | `vsce publish -p "$VSCE_PAT"`, a hook of release-it                                       |
| GitHub Packages, my private tools | `@theodrosyimer/contract`, the pilot     | the release workflow's `pnpm publish` with its own `GITHUB_TOKEN` (`packages: write`)     |
| My registry, Verdaccio on my Mac  | none yet (`verdaccio-setup`'s step 1)    | not GitHub's runners: they cannot reach the Mac (`verdaccio-setup/plan.md`, "The design") |

**An npm package publishes only from its release workflow.** npm trusts one workflow file, by its
name, `.yml` included, in `.github/workflows/`, and only on GitHub's own runners
([docs.npmjs.com/trusted-publishers](https://docs.npmjs.com/trusted-publishers/)). So the name
`release.yml` is part of what the setup promises.

Each target needs its own permission in the workflow, and nothing more:

| Target              | What the workflow needs                                                         |
| ------------------- | ------------------------------------------------------------------------------- |
| GitHub release      | `contents: write`, for the commit, the tag and the release                      |
| npm                 | also `id-token: write`, which npm's trusted publishing and provenance use       |
| GitHub Packages     | also `packages: write`; the package carries the scope of its repository's owner |
| VS Code Marketplace | the secret `VSCE_PAT`; both extensions grant `contents: write` alone            |
| Verdaccio           | a publisher's token                                                             |

I looked for other targets in all my projects (Open VSX, JSR, `ghcr.io`, `docker push`) and found
none, outside forks (gpt-crawler, shadcn-ui, radashi). `tt-package-demo` releases with changesets,
not to another target. The projects under `work/` were not read.

## What every project shares

Seven of my seven live configurations gave these settings the same value, so they are in the shared
one:

| Setting                                       | Value                                                                                                                                                                                                      |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `git.requireBranch`                           | `"main"` (ten of ten)                                                                                                                                                                                      |
| `git.commitMessage`                           | `"chore(release): release v${version}"` (ten of ten)                                                                                                                                                       |
| `git.requireUpstream`                         | `false`                                                                                                                                                                                                    |
| `git.requireCleanWorkingDir`                  | `false`                                                                                                                                                                                                    |
| `github.release`                              | `true` (ten of ten)                                                                                                                                                                                        |
| `@release-it/conventional-changelog` `infile` | `"CHANGELOG.md"` (ten of ten)                                                                                                                                                                              |
| its `header`                                  | `"# Changelog"`                                                                                                                                                                                            |
| its `preset.name`                             | `"conventionalcommits"` (ten of ten)                                                                                                                                                                       |
| its `preset.types`                            | the same eight: `feat`, `fix`, `docs`, `style`, `refactor`, `perf` with their sections; `chore` and `test` hidden; the shared copy gives each type its `effect` since 2026-12-10 ("When a release is cut") |

They also all release from CI only: each `.github/workflows/release.yml` runs `pnpm release --ci`
(webcapt's `release` script is `release-it --ci` itself).

Three hooks are shared too:

- `before:init` tags a project that has no tag yet with its `package.json`'s version ("Which version a
  release starts from").
- `before:bump` gives the root, and every package of a monorepo, the release's version with `pnpm
  version`. It runs before the project's own `after:bump`, so an extension builds its `.vsix` at that
  version.
- `after:bump` stamps the skills a package ships, or a monorepo's packages, with it.

release-it runs a project's own `after:bump` as well, before the shared one (measured with 21.1.3,
2026-12-22). When the shared configuration is not installed, the project's first `before:init` hook
stops the run, with no commit and no tag.

## What differs by kind of project

The setup reads the kind from `package.json`, so I never have to say it:

| Kind              | `package.json` marks it by                     |
| ----------------- | ---------------------------------------------- |
| VS Code extension | `engines.vscode` (and `publisher`)             |
| nothing published | `"private": true`                              |
| npm package       | neither: `publishConfig` set, `private` absent |

No live project is an application: only one of my templates was, and it did not even have
release-it installed.

What each kind had:

| Setting               | npm package                                                                        | VS Code extension                                            | nothing published                                                          |
| --------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `npm`                 | `{ "publish": false }`: release-it bumps `package.json`, CI publishes              | `{ "publish": false }`                                       | `false`: the plugin is off, `package.json` keeps `0.0.0`                   |
| Who publishes         | the workflow's own `pnpm publish --access public`, through OIDC trusted publishing | `after:git:release`: `pnpm exec vsce publish -p "$VSCE_PAT"` | nobody                                                                     |
| `git.tagName`         | release-it's default, `${version}`: tags `4.2.0`                                   | `v${version}`                                                | `v${version}`                                                              |
| `github.releaseName`  | `v${version}`                                                                      | `<Product name> v${version}`                                 | `v${version}`                                                              |
| `github.assets`       | none                                                                               | `["*.vsix"]`                                                 | none                                                                       |
| `after:bump`          | an `echo`                                                                          | an `echo`, then `pnpm package` (builds the `.vsix`)          | none                                                                       |
| `before:init`         | an `echo`, `git pull`                                                              | two `echo`, `git pull`                                       | the project's own check: `renovate-config-validator --strict default.json` |
| `release.yml` trigger | `workflow_run` after "NPM Package CI" on `main`                                    | `push` to `main`                                             | `workflow_run` after "validate" on `main`                                  |

**Why `npm` is `false` and not `{ "publish": false }`, as those projects had it.** With `publish:
false`, release-it still writes the version itself, with `npm version`. npm refuses to run in a project
that names pnpm in `packageManager` or `devEngines`, as `pnpm init` writes it, so the release stopped
there. It also moved the root alone, never a monorepo's packages. With `npm: false` the plugin is not
loaded (`isEnabled` returns `options !== false`, `lib/plugin/npm/npm.js`), and `pnpm version -r` writes
every version (pnpm 12.10.0 to 12.31.0, 2026-12-28).

## Settings I removed because they did nothing

| Setting                                                        | In                                                                                   | Why it does nothing                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hooks["after:npm:publish"]`                                   | the shared copy, oxc-config, eslint-config, webcapt; removed from each on 2026-12-10 | release-it runs a hook `before:`/`after:` + plugin + one of its lifecycle methods: `init`, `beforeBump`, `bump`, `beforeRelease`, `release`, `afterRelease` (`lib/index.js` lines 56, 119, 128 in 21.0.2; 56, 121, 130 in 19.2.4). `publish` is none of them, so no `after:npm:publish` hook ever runs |
| `npm.skipChecks: true`                                         | the shared copy, oxc-config, eslint-config, webcapt; removed from each on 2026-12-10 | `init` returns at `if (publish === false \|\| isPrivate) return;` (line 38) before it reads `skipChecks` (line 40), in 19.2.4 and 21.0.2                                                                                                                                                               |
| `hooks["before:init"]` `echo 'Verifying theme file exists...'` | claude-code-schemas; removed on 2026-12-10                                           | copied from one-dark-pro-custom, a theme; claude-code-schemas has no theme file to verify, and the echo checks nothing in either                                                                                                                                                                       |

I also removed the `echo` hooks and the `git pull` hook from the shared configuration, on the same
day. The `echo` lines announced "trusted publishing" and "provenance" in a run where release-it
publishes nothing: the workflow's next step does, as oxc-config says (`the CI Publish step sends it
to npm with provenance`). release-it already prints each step, and `git pull` in CI would merge
commits CI never checked.

## The configurations I read

Ten files: seven live projects and three project templates
(`fd -H -t f -g '.release-it.json*' -E node_modules ~/dev/projects ~/dev/templates`).

| Project                             | Kind                                                                  | release-it       | Schema in the file | Tags (count)  |
| ----------------------------------- | --------------------------------------------------------------------- | ---------------- | ------------------ | ------------- |
| `personal/release-it-config` (this) | the shared copy                                                       | none             | 19                 | none          |
| `oss/oxc-config`                    | npm package                                                           | 21.0.2           | 21                 | `4.2.0` (9)   |
| `oss/eslint-config`                 | npm package                                                           | `^19.2.4`        | 19                 | `3.1.1` (104) |
| `oss/webcapt`                       | npm package                                                           | `^20.0.1`        | 19                 | `1.1.1` (35)  |
| `oss/claude-code-schemas`           | VS Code extension                                                     | `^19.2.4`        | none               | `v0.3.4` (9)  |
| `oss/one-dark-pro-custom`           | VS Code extension                                                     | `^20.0.1`        | none               | `v1.0.4` (4)  |
| `personal/renovate-setup`           | nothing published; an npm package since its `af6446f`, later that day | 21.0.2           | 21                 | `v1.2.0` (4)  |
| templates `dev/ts/browser-package/` | npm package template                                                  | `^15.10.3`       | none               | —             |
| templates `dev/ts/node/package/`    | npm package template                                                  | `^15.10.3`       | none               | —             |
| templates `dev/ts/node/app/`        | application template                                                  | not a dependency | none               | —             |

The versions are each project's `devDependencies`, and the tags come from `git tag`.

The three templates followed an older practice, and are not a kind of project: release-it 15,
`npm.publish: true` with an `NPM_TOKEN` in CI, Node 16, 18 and 20, and a changelog grouped by scope
(`writerOpts.groupBy: "scope"`), which no live project keeps. `npx auto-changelog -p` wrote
`CHANGELOG.md` a second time, after conventional-changelog. Their `.release-it.json` and
`release.yml`, the same in all three, are kept as they were in
[`templates/npm-token-release-it-15/`](../../release-it-config-setup/templates/npm-token-release-it-15/) (from templates
`619a175`).

## Versions

On 2026-12-10, release-it 21.2.0 and `@release-it/conventional-changelog` 12.0.2 were the latest.
Both need Node `^22.22.2 || ^24.15.0 || >=26.0.0`, so Node 24.14.1 is too old. Every live project's
`.nvmrc` is Node 26 (26.14.0, renovate-setup 26.15.0); 24.14.1 is the lowest my stack names. The
plugin accepts release-it 18 to 21.

I took release-it 21.1.3 instead of 21.2.0: that one was refused as "published only 3 days ago"
(2026-12-06). 21.1.3 (2026-11-22) was the newest before it.

## How I measured this

| What                                   | How                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| The tags of each project               | `git -C <project> tag --sort=-creatordate`, `git tag \| wc -l`                                                                 |
| Every tag is a version                 | `git tag \| rg -v '^v?[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'` prints none of the 165                                       |
| The settings all projects share        | each file flattened to its paths, the values grouped: `jq 'paths(type != "object" and type != "array")'`                       |
| The version and tag a release gets     | `--ci -d` in a scratch repository: `/private/tmp/claude-501/s/060508087329/scratchpad/probe/run.sh`                            |
| Which commits make a release           | the same way: `/private/tmp/claude-501/s/060508087329/scratchpad/probe/bump.sh`                                                |
| The workflow publishes only a release  | a real run in a scratch repository: `/private/tmp/claude-501/s/060508087329/scratchpad/probe/cut.sh`                           |
| Only npm needs `id-token: write`       | renovate-setup granted `contents: write` alone until its first npm publish added it (`af6446f`, `git log -S'id-token: write'`) |
| No other target                        | `rg -i` over every project's YAML files, `package.json` and `.release-it.json`                                                 |
| The latest versions, and their engines | `pnpm view`                                                                                                                    |
