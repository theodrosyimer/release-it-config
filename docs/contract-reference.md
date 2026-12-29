<!-- Generated from src/architecture/public-contract.schema.json. Do not edit: change the contract, record it, and the pre-commit hook writes this page again. -->

# Contract reference of `@thyi/release-it-config`

What `@thyi/release-it-config`'s contract makes possible, and nothing else: this page is generated from its recorded contract.

## Command line

- **program**: release-it-config
- **options**:
  - **text**:
    - **description**: Prints the answer for a person, in place of the JSON.
- **commands**:
  - **skill stamp**:
    - **word**:
      - **name**: version
    - **writes**: project-files
    - **description**: Gives every skill the package ships (`skills/<name>/SKILL.md`), and every one the packages of a monorepo ship (`<package>/skills/<name>/SKILL.md`), this version, as its `metadata.version`, and changes nothing else in it. The shared configuration runs it at each release, after release-it moves package.json to the new version, so the release commit holds both. Does nothing in a package with no skill, and refuses a `SKILL.md` with no front matter, which stops the release. Answers `{ version, written }`, the skills it changed.
    - **options**: `text`
    - **usage**: release-it-config skill stamp &lt;version&gt; [--text]
  - **vulnerability fix**:
    - **writes**: project-files
    - **description**: Fixes the vulnerable dependencies of my dependencies that Renovate cannot update, with pnpm overrides. The workflow `vulnerability-fix.yml` runs it each day; run anywhere else, it still pushes to the repository. It runs the CI on the overrides, on a branch, and moves `main` to the ones it passed. Answers `{ outcome, message, fixed, removed, failed }` (`vulnerabilityOutcomes`): the packages it fixed, the entries it removed, and the packages whose fix the CI failed. When the CI passes none, the exit status is 1.
    - **options**: `text`
    - **usage**: release-it-config vulnerability fix [--text]
- **faults**:
  - **front-matter-missing**:
    - **problem**: A `SKILL.md` has no front matter to hold its version. It stops the release.
    - **fix**: write its front matter between two --- lines at the top of the file
  - **audit-unreadable**:
    - **problem**: pnpm could not read the vulnerabilities: npm's registry did not answer.
    - **fix**: read what `pnpm audit --json` answers, then run the workflow again
  - **usage**:
    - **problem**: No command, an unknown one, an option or a word the command does not take, two options it does not take together, or an option or a word it needs and was not given.
    - **fix**: the usage the error names, that of the command, or of every command when none was read
  - **unexpected**:
    - **problem**: The command stopped on an error it does not handle: a bug, or a machine at fault.
    - **see**: standard error, which holds where it stopped
- **output**: The answer, one line of JSON on standard output: the value of the command, or `{ "error": { "code", "problem", "fix" } }`. With `--text`, the same for a person.
- **exitCodes**:
  - **0**: The command did what it says.
  - **1**: It refused, found what it looks for, or was stopped by one of its steps.
  - **2**: The error `usage`: the words of the call could not be read.
- **packageName**: @thyi/release-it-config
- **inDetail**:
  - **vulnerability fix**:
    - **leavesOut**:
      - **direct**: A vulnerable package that a package.json names itself: Renovate updates it.
      - **shipped**: A vulnerable package that my package brings to who installs it: an override stays in my repository, so it would only close GitHub's alert.
      - **noFix**: A vulnerability with no fixed version yet.
      - **own**: An override I wrote: it is never changed nor removed.
    - **removes**: An override it wrote, once the versions the parents ask for are no longer vulnerable. `.github/vulnerability-overrides.json` lists the ones it wrote.
    - **oneByOne**: When the CI fails with every fix together, each package is tried on top of the ones that passed.
    - **commit**: One `chore` commit, which cuts no release.
- **vulnerabilityOutcomes**:
  - **NothingToFix**: nothing to fix, and no override to remove
  - **Landed**: main holds the overrides the CI passed
  - **NonePassed**: the CI passed no fix: main is as it was
  - **MainMoved**: main moved while the CI ran: nothing was pushed, and the next run starts over

## Project layout

- **ciWorkflow**:
  - **path**: .github/workflows/main.yml
  - **description**: The CI workflow the setup writes, which `vulnerability fix` starts on its branch.
- **workspace**:
  - **path**: pnpm-workspace.yaml
  - **description**: Its `packages` patterns make a project a monorepo, and name its packages, the copy of the fitness functions left out (a folder with a `fitness.copy.json`). `vulnerability fix` writes its `overrides` there, and the fixes younger than the release age in `minimumReleaseAgeExclude`.
- **lockFile**:
  - **path**: pnpm-lock.yaml
  - **description**: pnpm's lock file, which `vulnerability fix` resolves again with its overrides.
- **vulnerabilityOverrides**:
  - **path**: .github/vulnerability-overrides.json
  - **description**: The overrides `vulnerability fix` wrote: it removes those once nothing needs them, and never touches yours.
- **skillsFolder**:
  - **path**: skills
  - **description**: The skills the package ships, one folder each; in a monorepo, each package's own `skills/` too. At each release, every `SKILL.md` there takes the release's version as its `metadata.version`, in the release commit.
