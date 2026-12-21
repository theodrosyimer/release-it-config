/**
 * The command line's words: its command, its options, its output, its exit codes, and what you
 * do by hand after `release-it-config setup`. The CLI (`src/cli.ts`) reads them from here,
 * and the contract records them, so the contract reference and the program cannot say different
 * things.
 */
export const COMMAND_LINE = {
  program: 'release-it-config',
  run: 'pnpm dlx @thyi/release-it-config setup',
  commands: {
    setup: {
      arguments:
        '[--target <npm|vscode-marketplace|github-release|verdaccio>] [--after <workflow>]',
      description:
        "Sets the project up, once, from its root, for its release target. Publishing is opt-in: with no `--target`, a project makes the GitHub release alone, unless package.json has `engines.vscode` (the VS Code Marketplace); a project whose release workflow publishes today is refused, writing nothing, until `--target` names what to do (`TargetMissingError`), so publishing is named on every run; `--target npm` publishes to npm, `--target github-release` stops it, removing the release workflow's npm steps and the `release:first-publish` script (`npmOutcomes.Stopped`). In a monorepo (`pnpm-workspace.yaml`) opted in to npm, every workspace package that is not private publishes, at one version, the root's (`monorepoPublishes`): `.release-it.json` gives each the root's version after the bump, and the release workflow publishes with `pnpm -r publish --access public`; a monorepo whose packages are all private makes one GitHub release. Writes `.release-it.json` extending the shared configuration, keeping the project's own `before:init` checks; writes `.github/workflows/release.yml` from my template for the target, run after the project's CI workflow (`--after` names it when several run on push and pull requests): it runs only for a successful CI run of a push to the repository's own `main`, releases only the commit that run tested, runs no check that run made, and publishes the compiled output that run uploaded, or builds the package itself after a CI workflow of the project's own, which uploads none; for a single package with no CI workflow, first writes `.github/workflows/main.yml` from my CI template (`ciWorkflow` of the project layout): its steps run the scripts the project's own `@thyi/test-config` lists, read from its installed copy, and `@thyi/oxc-config`'s checks, a component or mutation test only where the project has that script, no build job without a build script, and each job held to test-config's CI budget; the setup never runs test-config's setup; adds the `release` and `release:dry` scripts and the exact versions of release-it, its changelog plugin and the shared configuration to package.json; for the npm target, adds `release:first-publish` and, when package.json has no `files`, writes it from the package's entry points (`main`, `module`, `types`, `typings`, `exports`, `bin`): the top folder of each, or the file itself at the root, so npm publishes those alone; with no entry point it writes none; and, when its origin is on GitHub, writes `repository`, `homepage` and `bugs` for that repository where package.json has none, since npm's trusted publishing checks `repository.url`; keeps CHANGELOG.md out of the project's formatter; prints every file it writes with the project's own oxfmt when it is installed (`node_modules/.bin/oxfmt`), so the project's format check accepts it whatever its oxfmt configuration; turns `pnpm install --frozen-lockfile` into `pnpm ci` in the project's other workflows; writes `.nvmrc` with the setup's own Node when the project has none (`nodeVersionWritten`); moves package.json's `packageManager` to the pnpm the setup ships with (`packageManagerMoved`) when it names an older pnpm or none, keeping a newer one; writes no git hook: a project's git hooks and its commitlint configuration are `oxc-config setup`'s, and the ones earlier versions of this setup wrote are left as they are. For the npm target, run from a terminal on the run that opts in, or while npm does not hold the package: publishes a package npm does not hold yet from its latest release (its clean, tagged commit), then adds the release workflow as the package's trusted publisher, each stopping for your two-factor approval (`npmOutcomes`). Refused, writing nothing, when the project cannot release with it (`exitCodes`). Prints what it wrote, then what you do by hand (`byHand`).",
    },
    publish: {
      arguments: '',
      description:
        "Publishes the package to npm by hand, from a terminal at its root, as `pnpm release:first-publish` (`packageScripts`): signs you in (`pnpm login` when `pnpm whoami` fails), publishes the latest release when npm does not hold the package, from that release's tagged commit with a clean tree (`pnpm build` first when the package has a build script), then adds the release workflow `release.yml` as the package's trusted publisher, then unpublishes `0.0.0-stage` when npm lists that placeholder beside a release, never when it is the only version listed (`npmOutcomes.NotListedYet`); each step waits for your two-factor approval. For a package npm holds, it adds the trusted publisher alone. In a monorepo, it does so for every workspace package that is not private: one `pnpm -r publish`, then each package's trusted publisher. Writes no file; outside a terminal it asks nothing of npm (`npmOutcomes`).",
    },
  },
  options: {
    target:
      'The release target, one of `RELEASE_TARGET_NAMES`: the only way to opt in to publishing to npm (`npm`), and to opt out of it again (`github-release`).',
    after:
      'The name of the CI workflow the release runs after, when several run on push and on pull requests.',
  },
  output:
    'What the command wrote, one line each, then the steps by hand, on standard output; a refusal on standard error.',
  exitCodes: {
    '0': '`setup`: the project is set up, or already was. `publish`: done, or nothing to do (`npmOutcomes`).',
    '1': "`publish`: refused with no package.json or no package name. `setup`: refused, writing nothing: no package.json; a `packageManager` that names another manager than pnpm; a package.json whose version is not its latest tag's; release-it configuration that release-it would merge with the one the setup writes (a `release-it` key in package.json, a `.release-it.*` file other than `.release-it.json`); the npm target with a `publishConfig.registry` other than npm's, or where nothing would publish (a private package.json, no public workspace package); the Verdaccio target, which no runner reaches yet; a VS Code extension with no `package` script; a monorepo with no CI workflow (a workflow that runs on push and on pull requests is required to add release-it to a project); a single package with no CI workflow that installs no `@thyi/test-config` (`TestConfigMissingError`), or lacks a script its CI workflow would run (`MissingTestScriptsError`, naming the command that writes each); several CI workflows and no `--after`, or an `--after` that names none.",
    '3': '`setup`: the project is set up, but a step on npm failed. `publish`: a step on npm failed (`npmOutcomes.Failed`): its output says why; run the command again once it is fixed.',
    '2': 'A usage error: no command, an unknown one, an unknown option, a target that is none of the four, or an argument the command does not take.',
  },
  byHand: {
    install: "Run `pnpm install`: package.json gained release-it's development dependencies.",
    commit:
      'Commit the changes. The next `feat`, `fix`, `perf`, `revert` or breaking change on main cuts a release; the other commit types cut none.',
  },
  packageScripts: {
    release: {
      command: 'release-it',
      description: 'The release, as the release workflow runs it with `--ci`.',
    },
    'release:dry': {
      command: 'release-it --dry-run',
      description:
        "A preview of the next release, changing nothing (pnpm drops a `--dry-run` given after the script's name).",
    },
    'release:first-publish': {
      command: 'release-it-config publish',
      description:
        'For a project that publishes to npm: the first publish by hand and the trusted publisher (`commands.publish`).',
    },
  },
  monorepoPublishes:
    "a monorepo: every release publishes these workspace packages, at the root's one version",
  nodeVersionWritten:
    "wrote .nvmrc with the setup's own Node, the latest Renovate keeps it at: the release workflow sets Node up from it",
  packageManagerMoved:
    "moved packageManager to the setup's own pnpm, the latest Renovate keeps it at: the release workflow installs with `pnpm ci`, which pnpm 10 does not run",
  npmOutcomes: {
    NotInTerminal:
      "nothing done on npm: not run from a terminal, where npm's two-factor prompt could reach you; run it again from one",
    AlreadyOptedIn:
      'nothing to do: npm holds the package, and the project published there before this run',
    NoGitHubRepository:
      "nothing done on npm: the project's origin is not on github.com, so no workflow can be its trusted publisher",
    NoReleaseYet:
      "npm does not hold it and the project has no release yet: after its first release, whose publish step fails (npm sets a trusted publisher only for a package it holds), run the setup again from that release's commit",
    NotAtRelease:
      "npm does not hold it: run the setup again from that release's commit with a clean tree, to publish it by hand",
    Failed:
      'a step on npm failed, its output above says why; run the command again once it is fixed',
    Trusted: 'the release workflow `release.yml` is the trusted publisher',
    Stopped:
      'stopped publishing to npm: the release workflow has no npm step and package.json no `release:first-publish`; npm keeps the versions already published and their trusted publisher, which the setup never changes',
    RemovedPlaceholder:
      'unpublished `0.0.0-stage`, the placeholder npm makes when a package comes to exist, of',
    NotListedYet:
      'Nothing failed: npm takes some minutes to list a first publish. Run `pnpm release:first-publish` again once `pnpm view <package> versions` lists the release, to remove the `0.0.0-stage` placeholder npm made; it publishes nothing twice. Not listed yet',
  },
  byHandForTarget: {
    npm: "Approve npm's two-factor prompts when the setup publishes or adds the trusted publisher; when it could not (no release yet, outside a terminal), run `pnpm release:first-publish` from a terminal at the release's tag. The release workflow publishes every later release (docs/npm-first-publish-and-trusted-publisher.md).",
    'vscode-marketplace':
      'Add the repository secret `VSCE_PAT`, a Visual Studio Marketplace token allowed to publish the extension.',
    'github-packages':
      "Nothing more to publish: the release workflow publishes every release, the first included, with its own token. A repository that installs the package grants its workflow read access to it in the package's settings (Manage Actions access).",
    'github-release': 'Nothing more: the release is the GitHub release.',
    verdaccio: 'Nothing: the setup refuses this target for now.',
  },
} as const
