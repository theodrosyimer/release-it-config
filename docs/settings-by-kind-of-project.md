# The release-it settings, shared and by kind of project

What the owner's release-it configurations hold, measured on 2026-12-10: which settings every
project shares, which differ by the kind of project, and the settings that do nothing. The setup
script and the shared `.release-it.json` follow it.

## The configurations read

Found with `fd -H -t f -g '.release-it.json*' -E node_modules ~/dev/projects ~/dev/templates`: ten
files. Seven are live projects, three are project templates.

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

The release-it column is each `package.json`'s `devDependencies`; the tags are
`git -C <project> tag --sort=-creatordate` and `git tag | wc -l`.

The kind can be read from `package.json`, so the setup can derive it instead of asking:

| Kind              | `package.json` marks it by                     |
| ----------------- | ---------------------------------------------- |
| VS Code extension | `engines.vscode` (and `publisher`)             |
| nothing published | `"private": true`                              |
| npm package       | neither: `publishConfig` set, `private` absent |

No live project is an application: the `node/app` template carries a `.release-it.json`, but no
release-it dependency and no `release` script.

## Shared by every live project

Seven of seven live files (this one and the six projects) give each of these the same value; the
table was made by flattening each file to its paths and grouping the values
(`jq 'paths(type != "object" and type != "array")'`):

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

Every live project also releases in CI alone: each `.github/workflows/release.yml` runs
`pnpm release --ci` (webcapt's `release` script is `release-it --ci` itself).

## What differs by kind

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

Measured in release-it's source (`lib/plugin/npm/npm.js`, 21.0.2 and 19.2.4): with
`publish: false` the npm plugin still runs `npm version <version> --no-git-tag-version` in its
`bump`, which is how an npm package's `package.json` gets the version CI then publishes; with
`npm: false` the plugin is not loaded at all (`isEnabled` returns `options !== false`).

## Settings that do nothing

| Setting                                                        | In                                                                                   | Why it does nothing                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hooks["after:npm:publish"]`                                   | the shared copy, oxc-config, eslint-config, webcapt; removed from each on 2026-12-10 | release-it runs a hook `before:`/`after:` + plugin + one of its lifecycle methods: `init`, `beforeBump`, `bump`, `beforeRelease`, `release`, `afterRelease` (`lib/index.js` lines 56, 119, 128 in 21.0.2; 56, 121, 130 in 19.2.4). `publish` is none of them, so no `after:npm:publish` hook ever runs |
| `npm.skipChecks: true`                                         | the shared copy, oxc-config, eslint-config, webcapt; removed from each on 2026-12-10 | `init` returns at `if (publish === false \|\| isPrivate) return;` (line 38) before it reads `skipChecks` (line 40), in 19.2.4 and 21.0.2                                                                                                                                                               |
| `hooks["before:init"]` `echo 'Verifying theme file exists...'` | claude-code-schemas; removed on 2026-12-10                                           | copied from one-dark-pro-custom, a theme; claude-code-schemas has no theme file to verify, and the echo checks nothing in either                                                                                                                                                                       |

The `echo` lines that name "trusted publishing" and "provenance" (the shared copy, eslint-config,
webcapt) print in a run where release-it publishes nothing: the workflow's next step does.
oxc-config's rewrite says so (`the CI Publish step sends it to npm with provenance`). The shared
copy has no `echo` hook and no `git pull` since 2026-12-10 (AGENTS.md).

## The templates

The templates repository's three project templates were an older practice, not a kind; their
`.release-it.json` and `release.yml`, identical in all three, moved here unchanged as
[`templates/npm-token-release-it-15/`](../templates/npm-token-release-it-15/) (templates `619a175`): release-it
15, `npm.publish: true` with an `NPM_TOKEN` set in CI, Node 16, 18 and 20, and
`npx auto-changelog -p` after the bump, which writes `CHANGELOG.md` a second time after
conventional-changelog has written it. Their changelog is grouped by scope
(`writerOpts.groupBy: "scope"`), which no live project keeps.

## Which version a release starts from, and the form of its tag

release-it takes the last version from the first plugin that gives one, in this order: the
external plugins (`@release-it/conventional-changelog` gives none), then `npm`, `git`, `github`,
`version` (`lib/plugin/factory.js`, `pluginNames`; `lib/index.js` line 62, `reduceUntil`). The npm
plugin gives `package.json`'s `version`; the git plugin gives the latest tag's. With no answer it
starts from `0.0.0`. The bump itself comes from the commits since the latest tag
(conventional-changelog's bumper).

Without `git.tagName`, release-it looks for any tag (`git describe --tags --match=*`) and writes
the next one in the latest tag's form: `v${version}` when it starts with `v`, `${version}`
otherwise (`lib/plugin/GitBase.js`, `tagTemplate`). A project with no tag gets `${version}`.

Measured with release-it 21.0.2 and `@release-it/conventional-changelog` 12.0.0, `--ci -d` in a
scratch repository holding the releases `1.0.0` (`feat!`) and `1.1.0` (`feat`), then one `fix`
commit (`/private/tmp/claude-501/s/060508087329/scratchpad/probe/run.sh`, 2026-12-10):

| `package.json` | Tags     | `npm`              | `git.tagName` | Started from | Next version and tag | Changelog                             |
| -------------- | -------- | ------------------ | ------------- | ------------ | -------------------- | ------------------------------------- |
| `1.1.0`        | `1.1.0`  | `{publish: false}` | none          | `1.1.0`      | `1.1.1`, `1.1.1`     | the `fix` alone                       |
| `0.0.0`        | `1.1.0`  | `{publish: false}` | none          | `0.0.0`      | `0.0.1`, `0.0.1`     | the `fix` alone                       |
| `1.1.0`        | `v1.1.0` | `{publish: false}` | none          | `1.1.0`      | `1.1.1`, `v1.1.1`    | the `fix` alone                       |
| `1.1.0`        | `1.1.0`  | `{publish: false}` | `v${version}` | `1.1.0`      | `1.1.1`, `v1.1.1`    | every release again, `1.0.0` included |
| `1.1.0`        | `v1.1.0` | `{publish: false}` | `${version}`  | `1.1.0`      | `1.1.1`, `1.1.1`     | the `fix` alone                       |
| `0.0.0`        | `v1.1.0` | `false`            | none          | `1.1.0`      | `1.1.1`, `v1.1.1`    | the `fix` alone                       |
| `0.0.0`        | `1.1.0`  | `false`            | `v${version}` | `0.0.0`      | `0.0.1`, `v0.0.1`    | every release again                   |

So:

- **With the npm plugin on, `package.json`'s version is the start, whatever the tags say**: a
  project whose `package.json` lags its tags releases a lower version than it already has.
- **With it off, the latest tag is the start.**
- **Leaving `git.tagName` out keeps each project's form** with nothing to set; setting a form the
  project's tags do not have makes the changelog repeat every past release, and, with the npm
  plugin off, restarts the version at `0.0.1`.
- **Every tag must be a version**: `--match=*` takes any tag. In the six projects, no tag is
  anything else (`git tag | rg -v '^v?[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'` prints none
  of the 165).

## When a release is cut

A release is cut only when a commit since the last tag gives a consumer something new: a `feat`,
`fix`, `perf` or `revert`, or a breaking change of any type. `docs`, `style` and `refactor` reach
the next release's changelog without cutting one; `chore`, `test`, `build` and `ci` cut none and
never show. Without a release, release-it prints `No new version to release` and exits 0.

The preset decides it from each type's `effect` (`bump`, `changelog` or `hidden`;
conventional-changelog-conventionalcommits 10.4.0, `src/whatBump.js`): a type with no `effect`
bumps, and the `hidden: true` the copies carried is no longer read, so before 2026-12-10 every
commit cut a release (in `renovate-config`, every merged `chore(deps)` update). Measured with release-it 21.0.2 and
`@release-it/conventional-changelog` 12.0.0, a dry run after the tag `1.0.0`
(`/private/tmp/claude-501/s/060508087329/scratchpad/probe/bump.sh`, 2026-12-10):

| Commits since the tag          | With `hidden: true` (the copies)                   | With `effect` (this configuration) |
| ------------------------------ | -------------------------------------------------- | ---------------------------------- |
| `chore(deps): update renovate` | `1.0.1`, its line in the changelog with no section | none                               |
| `test: …`, `ci: …`, `build: …` | `1.0.1`                                            | none                               |
| `docs: a typo`                 | `1.0.1`                                            | none                               |
| `refactor: …`, `style: …`      | `1.0.1`                                            | none                               |
| `fix(deps): update zod`        | `1.0.1`                                            | `1.0.1`                            |
| `docs: a typo`, `feat: a flag` | `1.1.0`                                            | `1.1.0`, the `docs` line included  |
| `chore!: drop node 22`         | `2.0.0`                                            | `2.0.0`                            |

Renovate's updates follow it: `config:recommended` gives an update of `dependencies` the type
`fix` and every other update `chore` (`:semanticPrefixFixDepsChoreOthers`, renovate 45.16.3), so
a runtime dependency's update cuts a release and a development tool's does not. A pnpm catalog
entry is `chore` whatever it holds (its dependency type is `pnpm.catalog.default`).

The release workflow publishes only after a release: its release step reports `cut=true` when
HEAD moved (release-it's release commit), and `Publish` and `Verify Provenance` run only then.
Run for real in a scratch repository with this configuration
(`/private/tmp/claude-501/s/060508087329/scratchpad/probe/cut.sh`): after a `chore(deps)` commit,
no tag, version `1.0.0`, no output; after a `fix(deps)` commit, the tag `1.0.1`, `package.json` at
`1.0.1`, `cut=true`. Without that gate, `pnpm publish` would send a version the registry already
holds, which it refuses.

## Where a release can go

| Target                                     | Used by                                  | Runs on                                                                                   |
| ------------------------------------------ | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| GitHub release                             | every project                            | release-it's `github` plugin, with the workflow's `GITHUB_TOKEN`                          |
| npm's public registry                      | oxc-config, eslint-config, webcapt       | the release workflow's `pnpm publish`, through OIDC trusted publishing                    |
| VS Code Marketplace                        | claude-code-schemas, one-dark-pro-custom | `vsce publish -p "$VSCE_PAT"`, a hook of release-it                                       |
| GitHub Packages, the owner's private tools | `@theodrosyimer/contract`, the pilot     | the release workflow's `pnpm publish` with its own `GITHUB_TOKEN` (`packages: write`)     |
| The owner's registry, Verdaccio on the Mac | none yet (`verdaccio-setup`'s step 1)    | not GitHub's runners: they cannot reach the Mac (`verdaccio-setup/plan.md`, "The design") |

npm's trusted publishing ties a package to one workflow file: the publisher configured on
npmjs.com names the repository and the workflow's file name, `.yml` included, which must exist in
`.github/workflows/`; it needs `id-token: write`, and only GitHub-hosted runners, not self-hosted
ones ([docs.npmjs.com/trusted-publishers](https://docs.npmjs.com/trusted-publishers/), read
2026-12-10). So an npm package publishes only from its release workflow, and that file's name is
part of what the setup promises.

`id-token: write` is the npm registry's alone: it lets the job ask GitHub for the OIDC token
trusted publishing trades for a publish, and provenance signs with. A GitHub release needs
`contents: write` only (it creates the tag, the commit and the release with `GITHUB_TOKEN`); the
VS Code Marketplace publishes with `VSCE_PAT`, and claude-code-schemas' and one-dark-pro-custom's
workflows grant `contents: write` alone; GitHub Packages takes the workflow's `GITHUB_TOKEN`
with `packages: write`, for a package scoped to the repository's owner; Verdaccio takes a
publisher's token. renovate-setup
granted `contents: write` alone while it published nothing, and `id-token: write` came with its
first npm publish (`af6446f`, `git log -S'id-token: write'`).

No other target was found: `rg -i` over every project's YAML files, `package.json` and
`.release-it.json` for Open VSX, JSR, GitHub Packages, `ghcr.io` and `docker push` matched the
forks (gpt-crawler, shadcn-ui, radashi), the work projects under `work/` (not read), letters of
lockfile hashes, and `tt-package-demo`, which releases with changesets, not to another target.

## Facts the setup relies on

- **The latest versions** (`pnpm view`, 2026-12-10): release-it 21.2.0 and
  `@release-it/conventional-changelog` 12.0.2, both with engines
  `^22.22.2 || ^24.15.0 || >=26.0.0`; the plugin's peer range takes release-it 18 to 21. Every live
  project's `.nvmrc` is Node 26 (26.14.0, renovate-setup 26.15.0). Node 24.14.1, the floor the
  owner's stack names, is outside `^24.15.0`. The install gate refused release-it 21.2.0 on
  2026-12-10, "published only 3 days ago" (2026-12-06); 21.1.3 (2026-11-22) is the newest
  older one.
