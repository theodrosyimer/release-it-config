/**
 * The command line's words: its command, its options, its output, its exit codes, and what the
 * owner does by hand after `release-it-config setup`. The CLI (`src/cli.ts`) reads them from here,
 * and the contract records them, so the contract reference and the program cannot say different
 * things.
 */
export const COMMAND_LINE = {
  program: "release-it-config",
  run: "pnpm dlx @thyi/release-it-config setup",
  commands: {
    setup: {
      arguments:
        "[--target <npm|vscode-marketplace|github-release|verdaccio>] [--after <workflow>]",
      description:
        "Sets the project up, once, from its root, for its release target. Publishing is opt-in: with no `--target`, a project makes the GitHub release alone, unless package.json has `engines.vscode` (the VS Code Marketplace) or its release workflow already publishes to npm (a first run with `--target npm` opted in, and a later run keeps it); `--target npm` publishes to npm, `--target github-release` stops it. Writes `.release-it.json` extending the shared configuration, keeping the project's own `before:init` checks; writes `.github/workflows/release.yml` from the owner's template for the target, run after the project's CI workflow (`--after` names it when several run on push and pull requests), or on every push to main when it has none; adds the `release` and `release:dry` scripts and the exact versions of release-it, its changelog plugin and the shared configuration to package.json; keeps CHANGELOG.md out of the project's formatter; turns `pnpm install --frozen-lockfile` into `pnpm ci` in the project's other workflows; moves package.json's `packageManager` to the pnpm the setup ships with (`packageManagerMoved`) when it names an older pnpm or none, keeping a newer one; in a project with no pre-commit hook, writes `.githooks/pre-commit` running the `pnpm` checks its CI workflow runs, enabled by package.json's `prepare` (`preCommitHook`). For the npm target, run from a terminal on the run that opts in, or while npm does not hold the package: publishes a package npm does not hold yet from its latest release (its clean, tagged commit), then adds the release workflow as the package's trusted publisher, each stopping for the owner's two-factor approval (`npmOutcomes`). Refused, writing nothing, when the project cannot release with it (`exitCodes`). Prints what it wrote, then what the owner does by hand (`byHand`).",
    },
  },
  options: {
    target:
      "The release target, one of `RELEASE_TARGET_NAMES`: the only way to opt in to publishing to npm (`npm`), and to opt out of it again (`github-release`).",
    after:
      "The name of the CI workflow the release runs after, when several run on push and on pull requests.",
  },
  output:
    "What the command wrote, one line each, then the steps by hand, on standard output; a refusal on standard error.",
  exitCodes: {
    "0": "The project is set up, or already was.",
    "1": "The setup was refused, and wrote nothing: no package.json; a `packageManager` that names another manager than pnpm; a package.json whose version is not its latest tag's; release-it configuration that release-it would merge with the one the setup writes (a `release-it` key in package.json, a `.release-it.*` file other than `.release-it.json`); the npm target with a `publishConfig.registry` other than npm's; the Verdaccio target, which no runner reaches yet; a VS Code extension with no `package` script; several CI workflows and no `--after`, or an `--after` that names none.",
    "3": "The project is set up, but a step on npm failed (`npmOutcomes.Failed`): its output says why; run the setup again once it is fixed.",
    "2": "A usage error: no command, an unknown one, an unknown option, a target that is none of the four, or an argument the command does not take.",
  },
  byHand: {
    install:
      "Run `pnpm install`: package.json gained release-it's development dependencies, and its `prepare` enables the pre-commit hook the setup wrote.",
    commit:
      "Commit the changes. The next `feat`, `fix`, `perf`, `revert` or breaking change on main cuts a release; the other commit types cut none.",
  },
  packageManagerMoved:
    "moved packageManager to the setup's own pnpm, the latest Renovate keeps it at: the release workflow installs with `pnpm ci`, which pnpm 10 does not run",
  preCommitHook: {
    Kept: "kept the project's pre-commit hook",
    Written: "wrote the pre-commit hook, running the CI workflow's checks",
    NoCiChecks:
      "wrote no pre-commit hook: the project's CI workflow runs no single-line `pnpm` check, or the project has none",
  },
  npmOutcomes: {
    NotInTerminal:
      "nothing done on npm: the setup is not in a terminal, where npm's two-factor prompt could reach the owner; run it again from one",
    AlreadyOptedIn:
      "nothing to do: npm holds the package, and the project published there before this run",
    NoGitHubRepository:
      "nothing done on npm: the project's origin is not on github.com, so no workflow can be its trusted publisher",
    NoReleaseYet:
      "npm does not hold it and the project has no release yet: after its first release, whose publish step fails (npm sets a trusted publisher only for a package it holds), run the setup again from that release's commit",
    NotAtRelease:
      "npm does not hold it: run the setup again from that release's commit with a clean tree, to publish it by hand",
    Failed: "a step on npm failed, its output above says why; run the setup again once it is fixed",
    Trusted: "added the release workflow `release.yml` as the trusted publisher",
  },
  byHandForTarget: {
    npm: "Approve npm's two-factor prompts when the setup publishes or adds the trusted publisher: the release workflow publishes every later release (docs/npm-first-publish-and-trusted-publisher.md).",
    "vscode-marketplace":
      "Add the repository secret `VSCE_PAT`, a Visual Studio Marketplace token allowed to publish the extension.",
    "github-release": "Nothing more: the release is the GitHub release.",
    verdaccio: "Nothing: the setup refuses this target for now.",
  },
} as const;
