/**
 * The command line's words: its options, its commands and their usage, made by `defineCommandLine`
 * from the options each command takes, the faults they answer, what each command does in detail, and
 * what you do by hand after `release-it-config project setup`. The CLI (`src/cli.ts`) reads
 * them from here, and the contract records them, so the contract reference and the program cannot
 * say different things.
 */
import { defineCommandLine } from '@thyi/command-line'

import { RELEASE_TARGET_NAMES } from '#/release/contracts/release-targets'

export const COMMAND_LINE = {
  ...defineCommandLine({
    program: 'release-it-config',
    options: {
      target: {
        values: RELEASE_TARGET_NAMES,
        description:
          'Where a release goes, one of `RELEASE_TARGET_NAMES` (`releaseTargets`). Publishing to a registry is always named here, never guessed.',
      },
      after: {
        value: 'workflow',
        description:
          'The CI workflow the release waits for, by its name, when the project has several.',
      },
      'ci-only': {
        description:
          'Gives a project that is not released, or no longer, its CI alone: my CI workflow and my daily vulnerability fix, and nothing of a release. Never with `--target`, `--after` or `--private`, which are about a release.',
      },
      'allow-destructive': {
        value: 'path',
        repeated: true,
        description:
          "A path the setup may replace or remove, as the fault `destructive-action` named it, on the user's yes: a workflow of the project's own, or what releases the project. Only with `--ci-only`.",
      },
      private: {
        description:
          'Makes the package private, so nothing can publish it, not even by hand. For a single package whose target publishes to no registry.',
      },
    },
    commands: {
      'project setup': {
        options: ['target', 'after', 'private', 'ci-only', 'allow-destructive'],
        writes: 'project-files',
        description:
          "Sets a project up for its releases, once, from its root. It is safe to run again: it only writes what changed. When the project cannot release with it, it writes nothing and says why (`faults`). Answers `{ target, chainedAfter, written, keptChecks, monorepoPackages, packageManager, nodeVersion, npm, private, byHand }`, each only when it applies. When a step on npm fails, the project is set up all the same: `npm` then holds the step, its problem and its fix, and the exit status is 1. `private` holds what it did with package.json's own `private` (`privateOutcomes`). With `--ci-only`, it gives a project that is not released its CI alone (`inDetail`, `ciAlone`), ending its releases when it had some (`endOfRelease`), and answers `{ written, removed, npm, private, byHand }`, the last three when they apply.",
      },
      'skill stamp': {
        word: { name: 'version' },
        description:
          'Gives every skill the package ships (`skills/<name>/SKILL.md`) this version, as its `metadata.version`, and changes nothing else in it. The shared configuration runs it at each release, after release-it moves package.json to the new version, so the release commit holds both. Does nothing in a package with no skill, and refuses a `SKILL.md` with no front matter, which stops the release. Answers `{ version, written }`, the skills it changed.',
      },
      'vulnerability fix': {
        description:
          'Fixes the vulnerable dependencies of my dependencies that Renovate cannot update, with pnpm overrides. The workflow `vulnerability-fix.yml` runs it each day; run anywhere else, it still pushes to the repository. It runs the CI on the overrides, on a branch, and moves `main` to the ones it passed. Answers `{ outcome, message, fixed, removed, failed }` (`vulnerabilityOutcomes`): the packages it fixed, the entries it removed, and the packages whose fix the CI failed. When the CI passes none, the exit status is 1.',
      },
      'package publish': {
        description:
          "Publishes to npm the latest release npm does not hold: a package's first, which the release workflow cannot do, or one npm refused to the workflow. It runs as `pnpm release:first-publish`, from a terminal, at the project's root, and writes no file. Without a terminal it asks nothing of npm. Answers `{ npm }`, what was done there (`npmOutcomes`); a step that failed holds its problem and its fix, and the exit status is 1.",
      },
    },
    faults: {
      'no-package-json': {
        problem: 'There is no package.json.',
        fix: 'run the command at the root of the project',
      },
      'no-package-name': {
        problem: 'npm needs a name in package.json.',
        fix: 'add a name to package.json',
      },
      'other-package-manager': {
        problem: '`packageManager` names another manager than pnpm.',
        fix: 'move the project to pnpm',
      },
      'version-behind-tag': {
        problem: "package.json is not at the latest tag's version.",
        fix: "set package.json's version to the tag's",
      },
      'other-release-configuration': {
        problem:
          'Another release-it configuration would be mixed with the one the setup writes: a `release-it` key in package.json, or a `.release-it.*` file other than `.release-it.json`.',
        fix: 'move what the project needs of it into .release-it.json, and remove it',
      },
      'target-missing': {
        problem: 'The project publishes today, and the run names no `--target`.',
        fix: 'name its target with --target, to keep publishing or to stop',
      },
      'ci-alone': {
        problem:
          'The project was set up with `--ci-only`, and the run names neither `--ci-only` nor `--target`.',
        fix: 'name --ci-only to keep its CI alone, or --target to release it',
      },
      'other-registry': {
        problem: "`--target npm`, but `publishConfig.registry` is not npm's.",
        fix: 'remove publishConfig.registry, or choose another target',
      },
      'nothing-to-publish': {
        problem:
          'The target publishes to a registry, but every package of the monorepo is private.',
        fix: 'make a package public, or choose another target',
      },
      'private-refused': {
        problem: '`--private` with a target that publishes to a registry, or in a monorepo.',
        fix: "drop --private, or name --target github-release; in a monorepo, write `private` in the package's own package.json",
      },
      'no-github-repository': {
        problem: '`--target github-packages`, but the project is not on GitHub.',
        fix: 'set origin to its repository on github.com',
      },
      'package-scope': {
        problem:
          "`--target github-packages`, but the package is not scoped to its repository's owner.",
        fix: 'rename the package as the fault says',
      },
      'verdaccio-unreachable': {
        problem: "`--target verdaccio`, which GitHub's runners cannot reach yet.",
        fix: 'choose another target until a runner reaches it',
      },
      'package-script-missing': {
        problem: 'A VS Code extension has no `package` script.',
        fix: 'add a `package` script',
      },
      'test-config-missing': {
        problem:
          'The project has no CI workflow, and `@thyi/test-config` is not installed to write one.',
        fix: 'pnpm dlx @thyi/test-config project setup',
      },
      'script-missing': {
        problem: 'A script my CI workflow runs is missing.',
        fix: 'run the commands the fault names',
      },
      'checked-document-invalid': {
        problem:
          "An entry of package.json's `release-it-config.checkedDocuments` is no plain path of a file or a folder.",
        fix: 'name the file or the folder itself, with no pattern: a folder covers all it holds',
      },
      'main-workflow-taken': {
        problem:
          'The project has no CI workflow, and its `.github/workflows/main.yml`, where my CI workflow goes, is another workflow of its own.',
        fix: 'rename the file, or make it run on push and on pull requests',
      },
      'vulnerability-fix-taken': {
        problem:
          'The project has no CI workflow of its own, and its `.github/workflows/vulnerability-fix.yml`, where my daily vulnerability fix goes, is a workflow of its own. With `--ci-only`, the fault is `destructive-action`.',
        fix: 'rename the file',
      },
      'output-outside-dist': {
        problem:
          "A package's entry point is a file the build writes outside `dist`, the one folder my CI workflow tests and the release publishes.",
        fix: 'make the build write to `dist`, and name its files there in package.json',
      },
      'several-ci-workflows': {
        problem: 'Several CI workflows, and no `--after` to choose one.',
        fix: 'name one with --after <workflow>',
      },
      'ci-workflow-unknown': {
        problem: '`--after` names a workflow that does not exist.',
        fix: 'name one of the workflows the fault lists',
      },
      'destructive-action': {
        problem:
          'With `--ci-only`, the run would replace or remove what it did not write, or stop the releases (`paths`): a CI workflow of its own, the one at `.github/workflows/vulnerability-fix.yml`, a workflow that makes a release, or what the project added to its release. A part of a JSON file is named by its JSON Pointer. Nothing is written until each one is named.',
        fix: 'ask the user whether to replace or remove them; on their yes, run the command the fault gives',
      },
      'front-matter-missing': {
        problem: 'A `SKILL.md` has no front matter to hold its version. It stops the release.',
        fix: 'write its front matter between two --- lines at the top of the file',
      },
      'audit-unreadable': {
        problem: "pnpm could not read the vulnerabilities: npm's registry did not answer.",
        fix: 'read what `pnpm audit --json` answers, then run the workflow again',
      },
    },
  }),
  run: 'pnpm dlx @thyi/release-it-config project setup',
  inDetail: {
    'project setup': {
      publishing: {
        optIn:
          'With no `--target`, a project makes a GitHub release and nothing else; an extension (`engines.vscode` in package.json) also goes to the VS Code Marketplace.',
        everyRun:
          'A project that publishes today must name its `--target` on every run: its own target to keep publishing, `github-release` to stop.',
        stop: "`--target github-release` removes the publishing steps from the release workflow, and `release:first-publish` from package.json (`npmOutcomes.Stopped`). npm keeps what was published, and the setup never changes the package's trusted publisher.",
        monorepo:
          "Every workspace package that is not private is published, at the root's version, with `pnpm -r publish --access public`. When all are private, the repository makes one GitHub release.",
        firstPublish:
          'With `--target npm`, from a terminal, it also does what `package publish` does: on the run that opts in, or while npm does not hold the latest release.',
      },
      ciAlone: {
        what: 'With `--ci-only`, for a project that is not released, or no longer, a single package or a monorepo: my CI workflow, my daily vulnerability fix, and this package in `devDependencies`, which that fix runs. It treats `packageManager`, `.nvmrc` and the other workflows as `writes` says. It writes nothing of a release: no `release.yml`, no `.release-it.json`, no release script. Run `pnpm install` after it, since the CI installs from the lock file.',
        ownCi:
          "A CI workflow of the project's own, and a `vulnerability-fix.yml` the setup did not write, are replaced only on the user's yes: the setup first refuses with `destructive-action`, naming each one, and `--allow-destructive <path>`, once per path, replaces it. My two workflows keep the action versions they pin. What they ran that mine do not goes in the project's `check:own` script.",
        endOfRelease:
          "A project that is released is refused with `destructive-action`, naming `release.yml`, every other workflow whose steps run a command that makes a release (`pnpm release`, release-it, a package manager's `publish`, `vsce publish`, `gh release create`), whatever its name, and each part of its release the setup did not write: a check or a setting it added to `.release-it.json`, or the whole file when it does not extend the shared configuration, another release-it configuration, a release script it changed. Once each is named, its releases stop: those workflows, `.release-it.json`, the release scripts, release-it, its changelog plugin and the GitHub Packages registry are removed. CHANGELOG.md, its entry in the formatter, the tags, and `files`, `repository`, `homepage` and `bugs` stay. When you removed `release.yml` yourself, the rest goes with no question, but for what the project added.",
        afterRelease:
          'npm and GitHub Packages keep what was published. `npm` says so, `private` says when the package can still be published by hand, and `byHand` names the secret `VSCE_PAT` to delete.',
        everyRun:
          'A later run names `--ci-only` again, or `--target` to start releasing the project: with neither, it is refused.',
      },
      writes: {
        '.release-it.json':
          "Extends the shared configuration, and keeps the project's own `before:init` checks. In a monorepo, it gives every package the root's version.",
        '.github/workflows/release.yml':
          "My release workflow. It runs only after CI passes on a push to this repository's own `main`, never for a pull request or a fork, and releases only the commit CI tested, without checking it again. It publishes the files CI built; when the CI workflow is not mine, it builds them itself.",
        '.github/workflows/main.yml':
          "My CI workflow, for a project that has none, a single package or a monorepo. It runs the scripts the project's own `@thyi/test-config` lists, read from its installed copy, and `@thyi/oxc-config`'s checks. The component tests, the mutation tests and the build are there only when the project has the script, and `contract reference check` only when it has a `contract.json` and installs `@thyi/contract`. A check only one project has goes in its `check:own` script, which the static checks run too. Each job stops at test-config's CI budget.",
        '.github/workflows/vulnerability-fix.yml':
          "Runs `vulnerability fix` each day. Written only beside my CI workflow, which it starts on its branch. Its first line says the setup wrote it: a later run updates it, and a workflow of the project's own there is never overwritten (`vulnerability-fix-taken`), but on the user's yes with `--ci-only`.",
        'package.json, scripts':
          '`release` and `release:dry`; for npm, `release:first-publish` too (`packageScripts`).',
        'package.json, devDependencies':
          'release-it, its changelog plugin and this package, at exact versions.',
        'package.json, packageManager':
          "This package's own pnpm, when the project names an older one or none. A newer one is kept.",
        'package.json, files':
          'For npm, when it is missing: the top folder of each entry point, or the file itself at the root (`main`, `module`, `types`, `typings`, `exports`, `bin`), so nothing else is published. With no entry point, it stays missing.',
        'package.json, private':
          "For a single package. Removed for npm and GitHub Packages, which take no private package. Set to `true` with `--private`. Otherwise kept as it is: a package that stops publishing stays public, and the answer says so. In a monorepo, each package's own `private` says whether it is published, and is never changed. The visibility of the GitHub repository is another matter, never changed either.",
        'package.json, repository, homepage, bugs':
          "For npm, when they are missing and the project is on GitHub: npm's trusted publishing checks `repository.url`.",
        '.nvmrc': 'The latest Node, when the project has none.',
        "the formatter's ignore list": 'CHANGELOG.md, which release-it writes in its own format.',
        "the project's other workflows":
          '`pnpm install --frozen-lockfile` becomes `pnpm ci`; nothing else changes.',
      },
      leavesAlone: {
        gitHooks:
          'Git hooks and commitlint are set up by `oxc-config project setup`. The ones older versions of this setup wrote are left as they are.',
        testScripts:
          'Test scripts are set up by `test-config project setup`. This setup never runs it, but says when it is needed.',
      },
      formatting:
        "Every file is printed by the project's own oxfmt when it is installed (`node_modules/.bin/oxfmt`), so its format check passes, whatever its configuration.",
    },
    'vulnerability fix': {
      leavesOut: {
        direct: 'A vulnerable package that a package.json names itself: Renovate updates it.',
        shipped:
          "A vulnerable package that my package brings to who installs it: an override stays in my repository, so it would only close GitHub's alert.",
        noFix: 'A vulnerability with no fixed version yet.',
        own: 'An override I wrote: it is never changed nor removed.',
      },
      removes:
        'An override it wrote, once the versions the parents ask for are no longer vulnerable. `.github/vulnerability-overrides.json` lists the ones it wrote.',
      oneByOne:
        'When the CI fails with every fix together, each package is tried on top of the ones that passed.',
      commit: 'One `chore` commit, which cuts no release.',
    },
    'package publish': {
      steps: {
        '1 sign in': '`pnpm login`, when `pnpm whoami` fails.',
        '2 publish':
          "The latest release, when npm does not hold it, after `pnpm build` when there is a build script. The project must be on that release's commit, with nothing uncommitted.",
        '3 trust':
          "Registers `release.yml` as the package's trusted publisher, so the workflow publishes the next releases.",
        '4 clean up':
          'Removes `0.0.0-stage`, the placeholder npm makes, once npm lists a release beside it (`npmOutcomes.NotListedYet`).',
      },
      approval:
        'npm asks for your two-factor approval at each step. When npm already holds the latest release, only step 3 is left.',
      monorepo:
        'Publishes every public workspace package in one `pnpm -r publish`, then registers the trusted publisher of each one.',
    },
  },
  vulnerabilityOutcomes: {
    NothingToFix: 'nothing to fix, and no override to remove',
    Landed: 'main holds the overrides the CI passed',
    NonePassed: 'the CI passed no fix: main is as it was',
    MainMoved: 'main moved while the CI ran: nothing was pushed, and the next run starts over',
  },
  byHand: {
    install: "Run `pnpm install`: package.json gained release-it's development dependencies.",
    commit:
      'Commit the changes. The next `feat`, `fix`, `perf`, `revert` or breaking change on main cuts a release; the other commit types cut none.',
  },
  byHandForCiAlone: {
    install:
      "Run `pnpm install`: the CI installs from the lock file, and package.json's development dependencies changed.",
    commit: 'Commit the changes.',
    marketplaceSecret: 'Delete the repository secret `VSCE_PAT`: nothing uses it any more.',
  },
  packageScripts: {
    release: {
      command: 'release-it',
      description: 'Makes the release. The release workflow runs it, with `--ci`.',
    },
    'release:dry': {
      command: 'release-it --dry-run',
      description:
        'Shows what the next release would be, and changes nothing. It is a script of its own because pnpm drops a `--dry-run` typed after `pnpm release`.',
    },
    'release:first-publish': {
      command: 'release-it-config package publish --text',
      description:
        'For npm: publishes by hand the release npm does not hold, the first one included (`inDetail`, `package publish`).',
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
      'nothing to do: npm holds the latest release, and the project published there before this run',
    NoGitHubRepository:
      "nothing done on npm: the project's origin is not on github.com, so no workflow can be its trusted publisher",
    NoReleaseYet:
      "npm does not hold it and the project has no release yet: after its first release, whose publish step fails (npm sets a trusted publisher only for a package it holds), run the setup again from that release's commit",
    NotAtRelease:
      "npm does not hold it: check that release's tag out with a clean tree, then run the command again, to publish it by hand",
    Failed: 'a step on npm failed, its output above says why',
    Trusted: 'the release workflow `release.yml` is the trusted publisher',
    Stopped:
      'stopped publishing to npm: the release workflow has no npm step and package.json no `release:first-publish`; npm keeps the versions already published and their trusted publisher, which the setup never changes',
    ReleaseEnded:
      'stopped publishing to npm: nothing releases the project any more; npm keeps the versions already published and their trusted publisher, which the setup never changes',
    RemovedPlaceholder:
      'unpublished `0.0.0-stage`, the placeholder npm makes when a package comes to exist, of',
    NotListedYet:
      'Nothing failed: npm takes some minutes to list a first publish. Run `pnpm release:first-publish` again once `pnpm view <package> versions` lists the release, to remove the `0.0.0-stage` placeholder npm made; it publishes nothing twice. Not listed yet',
  },
  privateOutcomes: {
    Removed: 'removed `private` from package.json: a registry takes no private package',
    Set: 'set `private` to true in package.json: nothing can publish the package, not even by hand',
    StillPublic: 'package.json is still public, so it can still be published by hand',
  },
  byHandForTarget: {
    npm: "Approve npm's two-factor prompts when the setup publishes or adds the trusted publisher; when it could not (no release yet, outside a terminal), run `pnpm release:first-publish` from a terminal at the release's tag. The release workflow publishes every later release (release-it-config's docs/npm-first-publish-and-trusted-publisher.md).",
    'vscode-marketplace':
      'Add the repository secret `VSCE_PAT`, a Visual Studio Marketplace token allowed to publish the extension.',
    'github-packages':
      "Nothing more to publish: the release workflow publishes every release, the first included, with its own token. A repository that installs the package grants its workflow read access to it in the package's settings (Manage Actions access).",
    'github-release': 'Nothing more: the release is the GitHub release.',
    verdaccio: 'Nothing: the setup refuses this target for now.',
  },
} as const
