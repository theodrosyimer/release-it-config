<!-- Generated from src/architecture/public-contract.schema.json. Do not edit: change the contract, record it, and the pre-commit hook writes this page again. -->

# Contract reference of `@thyi/release-it-config`

What `@thyi/release-it-config`'s contract makes possible, and nothing else: this page is generated from its recorded contract.

## Command line

- **program**: release-it-config
- **run**: pnpm dlx @thyi/release-it-config setup
- **commands**:
  - **setup**:
    - **arguments**: [--target &lt;npm|vscode-marketplace|github-release|verdaccio&gt;] [--after &lt;workflow&gt;] [--git-hooks | --no-git-hooks]
    - **description**: Sets the project up, once, from its root, for its release target. Publishing is opt-in: with no `--target`, a project makes the GitHub release alone, unless package.json has `engines.vscode` (the VS Code Marketplace) or its release workflow already publishes to npm (a first run with `--target npm` opted in, and a later run keeps it); `--target npm` publishes to npm, `--target github-release` stops it, removing the release workflow's npm steps and the `release:first-publish` script (`npmOutcomes.Stopped`). In a monorepo (`pnpm-workspace.yaml`) opted in to npm, every workspace package that is not private publishes, at one version, the root's (`monorepoPublishes`): `.release-it.json` gives each the root's version after the bump, and the release workflow publishes with `pnpm -r publish --access public`; a monorepo whose packages are all private makes one GitHub release. Writes `.release-it.json` extending the shared configuration, keeping the project's own `before:init` checks; writes `.github/workflows/release.yml` from the owner's template for the target, run after the project's CI workflow (`--after` names it when several run on push and pull requests); adds the `release` and `release:dry` scripts and the exact versions of release-it, its changelog plugin and the shared configuration to package.json; for the npm target, adds `release:first-publish` and, when package.json has no `files`, writes it from the package's entry points (`main`, `module`, `types`, `typings`, `exports`, `bin`): the top folder of each, or the file itself at the root, so npm publishes those alone; with no entry point it writes none; and, when its origin is on GitHub, writes `repository`, `homepage` and `bugs` for that repository where package.json has none, since npm's trusted publishing checks `repository.url`; keeps CHANGELOG.md out of the project's formatter; turns `pnpm install --frozen-lockfile` into `pnpm ci` in the project's other workflows; writes `.nvmrc` with the setup's own Node when the project has none (`nodeVersionWritten`); moves package.json's `packageManager` to the pnpm the setup ships with (`packageManagerMoved`) when it names an older pnpm or none, keeping a newer one; gives the project its git hooks, in git's own hooks folder, unless it opted out (`--no-git-hooks`, kept on later runs until `--git-hooks`) or another tool manages its hooks: `.githooks/pre-commit` running lint-staged when it is installed (`oxc-config setup` installs it), `.githooks/commit-msg` running commitlint, `commitlint.config.mjs` extending the shared commitlint configuration, `prepare` pointing git there (`git config core.hooksPath .githooks`), and `@commitlint/cli` at the setup's exact version; a hook or a commitlint configuration the project has is kept, and a project on husky has its hooks moved there as written, husky removed (`gitHooks`). For the npm target, run from a terminal on the run that opts in, or while npm does not hold the package: publishes a package npm does not hold yet from its latest release (its clean, tagged commit), then adds the release workflow as the package's trusted publisher, each stopping for the owner's two-factor approval (`npmOutcomes`). Refused, writing nothing, when the project cannot release with it (`exitCodes`). Prints what it wrote, then what the owner does by hand (`byHand`).
  - **publish**:
    - **arguments**: (none)
    - **description**: Publishes the package to npm by hand, from a terminal at its root, as `pnpm release:first-publish` (`packageScripts`): signs the owner in (`pnpm login` when `pnpm whoami` fails), publishes the latest release when npm does not hold the package, from that release's tagged commit with a clean tree (`pnpm build` first when the package has a build script), then adds the release workflow `release.yml` as the package's trusted publisher, then unpublishes `0.0.0-stage` when npm lists that placeholder; each step waits for the owner's two-factor approval. For a package npm holds, it adds the trusted publisher alone. In a monorepo, it does so for every workspace package that is not private: one `pnpm -r publish`, then each package's trusted publisher. Writes no file; outside a terminal it asks nothing of npm (`npmOutcomes`).
- **options**:
  - **target**: The release target, one of `RELEASE_TARGET_NAMES`: the only way to opt in to publishing to npm (`npm`), and to opt out of it again (`github-release`).
  - **after**: The name of the CI workflow the release runs after, when several run on push and on pull requests.
  - **gitHooks**: `--no-git-hooks` opts the project out of the git hooks, recorded in package.json (`release-it-config.gitHooks: false`) so a later run keeps it; `--git-hooks` opts it in again. With neither, a project that did not opt out gets them.
- **output**: What the command wrote, one line each, then the steps by hand, on standard output; a refusal on standard error.
- **exitCodes**:
  - **0**: `setup`: the project is set up, or already was. `publish`: done, or nothing to do (`npmOutcomes`).
  - **1**: `publish`: refused with no package.json or no package name. `setup`: refused, writing nothing: no package.json; a `packageManager` that names another manager than pnpm; a package.json whose version is not its latest tag's; release-it configuration that release-it would merge with the one the setup writes (a `release-it` key in package.json, a `.release-it.*` file other than `.release-it.json`); the npm target with a `publishConfig.registry` other than npm's, or where nothing would publish (a private package.json, no public workspace package); the Verdaccio target, which no runner reaches yet; a VS Code extension with no `package` script; no CI workflow (a workflow that runs on push and on pull requests is required to add release-it to a project); several CI workflows and no `--after`, or an `--after` that names none.
  - **2**: A usage error: no command, an unknown one, an unknown option, a target that is none of the four, or an argument the command does not take.
  - **3**: `setup`: the project is set up, but a step on npm failed. `publish`: a step on npm failed (`npmOutcomes.Failed`): its output says why; run the command again once it is fixed.
- **byHand**:
  - **install**: Run `pnpm install`: package.json gained release-it's development dependencies, and with the git hooks the `prepare` that points git at `.githooks`.
  - **commit**: Commit the changes. The next `feat`, `fix`, `perf`, `revert` or breaking change on main cuts a release; the other commit types cut none.
- **packageScripts**:
  - **release**:
    - **command**: release-it
    - **description**: The release, as the release workflow runs it with `--ci`.
  - **release:dry**:
    - **command**: release-it --dry-run
    - **description**: A preview of the next release, changing nothing (pnpm drops a `--dry-run` given after the script's name).
  - **release:first-publish**:
    - **command**: release-it-config publish
    - **description**: For a project that publishes to npm: the first publish by hand and the trusted publisher (`commands.publish`).
- **monorepoPublishes**: a monorepo: every release publishes these workspace packages, at the root's one version
- **nodeVersionWritten**: wrote .nvmrc with the setup's own Node, the latest Renovate keeps it at: the release workflow sets Node up from it
- **packageManagerMoved**: moved packageManager to the setup's own pnpm, the latest Renovate keeps it at: the release workflow installs with `pnpm ci`, which pnpm 10 does not run
- **gitHooks**:
  - **Kept**: kept the project's own git hooks, managed by
  - **Written**: wrote the git hooks: lint-staged before a commit, commitlint on its message
  - **OptedOut**: wrote no git hook: the project opted out (`--git-hooks` opts it in again)
  - **InPlace**: the git hooks were already in place
  - **Removed**: moved husky's hooks there and removed
- **npmOutcomes**:
  - **NotInTerminal**: nothing done on npm: not run from a terminal, where npm's two-factor prompt could reach the owner; run it again from one
  - **AlreadyOptedIn**: nothing to do: npm holds the package, and the project published there before this run
  - **NoGitHubRepository**: nothing done on npm: the project's origin is not on github.com, so no workflow can be its trusted publisher
  - **NoReleaseYet**: npm does not hold it and the project has no release yet: after its first release, whose publish step fails (npm sets a trusted publisher only for a package it holds), run the setup again from that release's commit
  - **NotAtRelease**: npm does not hold it: run the setup again from that release's commit with a clean tree, to publish it by hand
  - **Failed**: a step on npm failed, its output above says why; run the command again once it is fixed
  - **Trusted**: added the release workflow `release.yml` as the trusted publisher
  - **Stopped**: stopped publishing to npm: the release workflow has no npm step and package.json no `release:first-publish`; npm keeps the versions already published and their trusted publisher, which the setup never changes
  - **RemovedPlaceholder**: unpublished `0.0.0-stage`, the placeholder npm makes when a package comes to exist, of
- **byHandForTarget**:
  - **npm**: Approve npm's two-factor prompts when the setup publishes or adds the trusted publisher; when it could not (no release yet, outside a terminal), run `pnpm release:first-publish` from a terminal at the release's tag. The release workflow publishes every later release (docs/npm-first-publish-and-trusted-publisher.md).
  - **vscode-marketplace**: Add the repository secret `VSCE_PAT`, a Visual Studio Marketplace token allowed to publish the extension.
  - **github-release**: Nothing more: the release is the GitHub release.
  - **verdaccio**: Nothing: the setup refuses this target for now.

## Release targets

- **npm**:
  - **description**: The npm public registry: the release workflow publishes with `pnpm publish --access public` through OIDC trusted publishing, after release-it's GitHub release.
  - **readFrom**: Never read: publishing to npm is opt-in, named with `--target npm`; a project whose release workflow already publishes to npm keeps it.
- **vscode-marketplace**:
  - **description**: The VS Code Marketplace: release-it builds the extension with the project's `package` script after the bump, attaches every `*.vsix` to the GitHub release, then publishes it with `vsce publish` and the repository secret `VSCE_PAT`.
  - **readFrom**: A package.json with `engines.vscode`.
- **github-release**:
  - **description**: The GitHub release alone: nothing is published anywhere else.
  - **readFrom**: The default: a package.json with no `engines.vscode`.
- **verdaccio**:
  - **description**: The owner's npm registry, Verdaccio on the Mac. Refused for now: GitHub's runners cannot reach it, and the owner's homelab runners do not exist yet.
  - **readFrom**: Never read: named with `--target verdaccio`, which is refused for now.

## Shared configuration

- **packageName**: @thyi/release-it-config
- **description**: Every project's `.release-it.json` extends the shared configuration from the installed package, so a new version of the package changes every project's release through one Renovate pull request.
- **extendsPaths**:
  - **npm**: ./node_modules/@thyi/release-it-config
  - **github-release**: ./node_modules/@thyi/release-it-config
  - **verdaccio**: ./node_modules/@thyi/release-it-config
  - **vscode-marketplace**: ./node_modules/@thyi/release-it-config/targets/vscode-marketplace/
- **guardDescription**: The first `before:init` hook stops the release when the shared configuration is not installed: release-it would otherwise run with its own defaults, since an `extends` it cannot read is skipped with a warning.

## Project layout

- **releaseConfiguration**:
  - **path**: .release-it.json
  - **description**: release-it's configuration, which the setup writes: it extends the shared configuration installed in node_modules, and keeps the project's own `before:init` checks.
- **otherReleaseConfigurations**:
  - **paths**: `.release-it.js`, `.release-it.cjs`, `.release-it.mjs`, `.release-it.ts`, `.release-it.yaml`, `.release-it.yml`, `.release-it.toml`, `.release-it.json5`, `.release-it.jsonc`
  - **description**: Every other file release-it reads its configuration from: one makes the setup refuse, since release-it would merge it with the one the setup writes.
- **packageJson**:
  - **path**: package.json
  - **description**: Tells the release target; its `packageManager` moves to the setup's own pnpm when it names an older one or none; gains the `release` and `release:dry` scripts and release-it's development dependencies, and with the git hooks `@commitlint/cli` and a `prepare` pointing git at `.githooks`, husky leaving both; `release-it-config.gitHooks: false` records that the project opted out of the git hooks; a `release-it` key, which release-it would merge too, makes the setup refuse.
- **releaseWorkflow**:
  - **path**: .github/workflows/release.yml
  - **description**: The release workflow, the owner's template for the target. It runs after the project's CI workflow, which a project needs to be set up.
- **workflowsFolder**:
  - **path**: .github/workflows
  - **description**: Where the setup looks for the CI workflow the release runs after (one that runs on push and on pull requests), and for the action digests the project already pins; in each workflow but the release workflow, a step that runs `pnpm install --frozen-lockfile` comes to run `pnpm ci`.
- **oxfmtConfiguration**:
  - **path**: .oxfmtrc.json
  - **description**: When the project holds it, CHANGELOG.md joins its `ignorePatterns`: release-it writes the changelog in a form the format check refuses.
- **oxfmtConfigurationModule**:
  - **path**: oxfmt.config.ts
  - **description**: As `oxc-config setup` writes it: when the project holds it, CHANGELOG.md joins its `ignorePatterns`, for the same reason, printed as the preset's `oxfmt --check` accepts it.
- **prettierIgnore**:
  - **path**: .prettierignore
  - **description**: In a project that uses Prettier, CHANGELOG.md joins it, for the same reason; the setup writes the file when it is absent.
- **changelog**:
  - **path**: CHANGELOG.md
  - **description**: The changelog release-it writes at each release.
- **workspace**:
  - **path**: pnpm-workspace.yaml
  - **description**: A monorepo: its `packages` patterns name the workspace packages. Opted in to npm, the ones that are not private publish at the root's one version; all private, the repository makes one GitHub release.
- **nodeVersion**:
  - **path**: .nvmrc
  - **description**: The Node version the release workflow sets up (`node-version-file: .nvmrc`). A project without one gets the setup's own, the latest Node, which Renovate keeps current; one the project has is kept.
- **preCommitHook**:
  - **path**: .githooks/pre-commit
  - **description**: The pre-commit hook, in git's own hooks folder, which package.json's `prepare` points git at (`git config core.hooksPath .githooks`): it runs `pnpm exec lint-staged` when lint-staged is installed (`node_modules/.bin/lint-staged`), whatever file holds its configuration; `oxc-config setup` installs it with its formatting and linting of the staged files, and a project that opted out of it commits without it. Written executable when absent; one the project has is kept as written.
- **commitMessageHook**:
  - **path**: .githooks/commit-msg
  - **description**: The commit-msg hook: it runs `pnpm exec commitlint --edit`, so a commit whose message the shared commitlint configuration refuses never happens. Written executable when absent; one the project has is kept.
- **huskyHooks**:
  - **path**: .husky
  - **description**: Husky's folder, which the setup wrote before (husky is no longer maintained): each hook it holds moves to `.githooks` as written, unless `.githooks` holds one by that name, then the folder goes, with husky from devDependencies and `prepare`.
- **commitlintConfiguration**:
  - **path**: commitlint.config.mjs
  - **description**: Extends the shared commitlint configuration installed in node_modules: the commit types the release configuration knows, and the owner's rules for the header and the body. Written when the project has no commitlint configuration of its own.
- **otherCommitlintConfigurations**:
  - **paths**: `commitlint.config.js`, `commitlint.config.cjs`, `commitlint.config.ts`, `.commitlintrc`, `.commitlintrc.json`, `.commitlintrc.yaml`, `.commitlintrc.yml`, `.commitlintrc.js`, `.commitlintrc.cjs`, `.commitlintrc.mjs`
  - **description**: A commitlint configuration the project already has: kept as it is, and none written.
- **otherHookManagers**:
  - **paths**: `lefthook.yml`, `lefthook.yaml`, `lefthook.json`, `.lefthook.yml`, `.lefthook.yaml`, `.pre-commit-config.yaml`, `.git/hooks/pre-commit`
  - **description**: Another tool's git hooks, as git's `core.hooksPath` (other than `.githooks` and husky's `.husky/_`) or package.json's `simple-git-hooks` also tell: the setup writes no hook, no commitlint configuration and no `prepare` then, and leaves them as they are.
