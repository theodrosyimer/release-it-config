# The release-it settings, shared and by kind of project

What the owner's release-it configurations hold, measured on 2026-12-10: which settings every
project shares, which differ by the kind of project, and the settings that do nothing. The setup
script and the shared `.release-it.json` follow it.

## The configurations read

Found with `fd -H -t f -g '.release-it.json*' -E node_modules ~/dev/projects ~/dev/templates`: ten
files. Seven are live projects, three are project templates.

| Project                              | Kind                 | release-it  | Schema in the file | Tags (count)                    |
| ------------------------------------ | -------------------- | ----------- | ------------------ | ------------------------------- |
| `personal/release-it-config` (this)  | the shared copy      | none        | 19                 | none                            |
| `oss/oxc-config`                     | npm package          | 21.0.2      | 21                 | `4.2.0` (9)                     |
| `oss/eslint-config`                  | npm package          | `^19.2.4`   | 19                 | `3.1.1` (104)                   |
| `oss/webcapt`                        | npm package          | `^20.0.1`   | 19                 | `1.1.1` (35)                    |
| `oss/claude-code-schemas`            | VS Code extension    | `^19.2.4`   | none               | `v0.3.4` (9)                    |
| `oss/one-dark-pro-custom`            | VS Code extension    | `^20.0.1`   | none               | `v1.0.4` (4)                    |
| `personal/renovate-setup`            | nothing published    | 21.0.2      | 21                 | `v1.0.0` (1)                    |
| templates `dev/ts/browser-package/`  | npm package template | `^15.10.3`  | none               | —                               |
| templates `dev/ts/node/package/`     | npm package template | `^15.10.3`  | none               | —                               |
| templates `dev/ts/node/app/`         | application template | not a dependency | none          | —                               |

The release-it column is each `package.json`'s `devDependencies`; the tags are
`git -C <project> tag --sort=-creatordate` and `git tag | wc -l`.

The kind can be read from `package.json`, so the setup can derive it instead of asking:

| Kind              | `package.json` marks it by                                          |
| ----------------- | ------------------------------------------------------------------- |
| VS Code extension | `engines.vscode` (and `publisher`)                                  |
| nothing published | `"private": true`                                                   |
| npm package       | neither: `publishConfig` set, `private` absent                      |

No live project is an application: the `node/app` template carries a `.release-it.json`, but no
release-it dependency and no `release` script.

## Shared by every live project

Seven of seven live files (this one and the six projects) give each of these the same value; the
table was made by flattening each file to its paths and grouping the values
(`jq 'paths(type != "object" and type != "array")'`):

| Setting                                         | Value                                    |
| ----------------------------------------------- | ---------------------------------------- |
| `git.requireBranch`                             | `"main"` (ten of ten)                    |
| `git.commitMessage`                             | `"chore(release): release v${version}"` (ten of ten) |
| `git.requireUpstream`                           | `false`                                  |
| `git.requireCleanWorkingDir`                    | `false`                                  |
| `github.release`                                | `true` (ten of ten)                      |
| `@release-it/conventional-changelog` `infile`   | `"CHANGELOG.md"` (ten of ten)            |
| its `header`                                    | `"# Changelog"`                          |
| its `preset.name`                               | `"conventionalcommits"` (ten of ten)     |
| its `preset.types`                              | the same eight: `feat`, `fix`, `docs`, `style`, `refactor`, `perf` with their sections; `chore` and `test` hidden |

Every live project also releases in CI alone: each `.github/workflows/release.yml` runs
`pnpm release --ci` (webcapt's `release` script is `release-it --ci` itself).

## What differs by kind

| Setting                    | npm package                                    | VS Code extension                                  | nothing published           |
| -------------------------- | ---------------------------------------------- | -------------------------------------------------- | --------------------------- |
| `npm`                      | `{ "publish": false }`: release-it bumps `package.json`, CI publishes | `{ "publish": false }`                | `false`: the plugin is off, `package.json` keeps `0.0.0` |
| Who publishes              | the workflow's own `pnpm publish --access public`, through OIDC trusted publishing | `after:git:release`: `pnpm exec vsce publish -p "$VSCE_PAT"` | nobody |
| `git.tagName`              | release-it's default, `${version}`: tags `4.2.0` | `v${version}`                                     | `v${version}`               |
| `github.releaseName`       | `v${version}`                                  | `<Product name> v${version}`                       | `v${version}`               |
| `github.assets`            | none                                           | `["*.vsix"]`                                       | none                        |
| `after:bump`               | an `echo`                                      | an `echo`, then `pnpm package` (builds the `.vsix`) | none                       |
| `before:init`              | an `echo`, `git pull`                          | two `echo`, `git pull`                             | the project's own check: `renovate-config-validator --strict default.json` |
| `release.yml` trigger      | `workflow_run` after "NPM Package CI" on `main` | `push` to `main`                                  | `workflow_run` after "validate" on `main` |

Measured in release-it's source (`lib/plugin/npm/npm.js`, 21.0.2 and 19.2.4): with
`publish: false` the npm plugin still runs `npm version <version> --no-git-tag-version` in its
`bump`, which is how an npm package's `package.json` gets the version CI then publishes; with
`npm: false` the plugin is not loaded at all (`isEnabled` returns `options !== false`).

## Settings that do nothing

| Setting                                        | In                                              | Why it does nothing |
| ---------------------------------------------- | ----------------------------------------------- | ------------------- |
| `hooks["after:npm:publish"]`                   | oxc-config, eslint-config, webcapt; the shared copy until 2026-12-10 | release-it runs a hook `before:`/`after:` + plugin + one of its lifecycle methods: `init`, `beforeBump`, `bump`, `beforeRelease`, `release`, `afterRelease` (`lib/index.js` lines 56, 119, 128 in 21.0.2; 56, 121, 130 in 19.2.4). `publish` is none of them, so no `after:npm:publish` hook ever runs |
| `npm.skipChecks: true`                         | oxc-config, eslint-config, webcapt; the shared copy until 2026-12-10 | `init` returns at `if (publish === false \|\| isPrivate) return;` (line 38) before it reads `skipChecks` (line 40), in 19.2.4 and 21.0.2 |
| `hooks["before:init"]` `echo 'Verifying theme file exists...'` | claude-code-schemas            | copied from one-dark-pro-custom, a theme; claude-code-schemas has no theme file to verify, and the echo checks nothing in either |

The `echo` lines that name "trusted publishing" and "provenance" (the shared copy, eslint-config,
webcapt) print in a run where release-it publishes nothing: the workflow's next step does.
oxc-config's rewrite says so (`the CI Publish step sends it to npm with provenance`).

## The templates

The templates repository's three project templates are an older practice, not a kind: release-it
15, `npm.publish: true` with an `NPM_TOKEN` set in CI, Node 16, 18 and 20, and
`npx auto-changelog -p` after the bump, which writes `CHANGELOG.md` a second time after
conventional-changelog has written it. Their changelog is grouped by scope
(`writerOpts.groupBy: "scope"`), which no live project keeps.

## Facts the setup relies on

- **release-it reads the last release from the tags `tagName` matches.** A project that changes the
  form of its tags (`4.2.0` to `v4.2.0`) has no tag of the new form; what version and changelog
  release-it then computes is not measured.
- **The latest versions** (`pnpm view`, 2026-12-10): release-it 21.2.0 and
  `@release-it/conventional-changelog` 12.0.2, both with engines
  `^22.22.2 || ^24.15.0 || >=26.0.0`; the plugin's peer range takes release-it 18 to 21. Every live
  project's `.nvmrc` is Node 26 (26.14.0, renovate-setup 26.15.0). Node 24.14.1, the floor the
  owner's stack names, is outside `^24.15.0`.
