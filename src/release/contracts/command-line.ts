/**
 * The command line's words: its commands and their usage, made by `defineCommandLine`, the faults they
 * answer, and what each command does in detail. The CLI (`src/cli.ts`) reads them from here, and the
 * contract records them, so the contract reference and the program cannot say different things.
 */
import { defineCommandLine } from '@thyi/command-line'

export const COMMAND_LINE = {
  ...defineCommandLine({
    program: 'release-it-config',
    options: {},
    commands: {
      'skill stamp': {
        word: { name: 'version' },
        writes: 'project-files',
        description:
          'Gives every skill the package ships (`skills/<name>/SKILL.md`), and every one the packages of a monorepo ship (`<package>/skills/<name>/SKILL.md`), this version, as its `metadata.version`, and changes nothing else in it. The shared configuration runs it at each release, after release-it moves package.json to the new version, so the release commit holds both. Does nothing in a package with no skill, and refuses a `SKILL.md` with no front matter, which stops the release. Answers `{ version, written }`, the skills it changed.',
      },
      'vulnerability fix': {
        writes: 'project-files',
        description:
          'Fixes the vulnerable dependencies of my dependencies that Renovate cannot update, with pnpm overrides. The workflow `vulnerability-fix.yml` runs it each day; run anywhere else, it still pushes to the repository. It runs the CI on the overrides, on a branch, and moves `main` to the ones it passed. Answers `{ outcome, message, fixed, removed, failed }` (`vulnerabilityOutcomes`): the packages it fixed, the entries it removed, and the packages whose fix the CI failed. When the CI passes none, the exit status is 1.',
      },
    },
    faults: {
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
  packageName: '@thyi/release-it-config',
  inDetail: {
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
  },
  vulnerabilityOutcomes: {
    NothingToFix: 'nothing to fix, and no override to remove',
    Landed: 'main holds the overrides the CI passed',
    NonePassed: 'the CI passed no fix: main is as it was',
    MainMoved: 'main moved while the CI ran: nothing was pushed, and the next run starts over',
  },
} as const
