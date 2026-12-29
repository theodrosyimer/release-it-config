/**
 * Where the commands read and write in a project, each path from the project's root. The commands read
 * them from here, and the contract records them, so the contract reference and the program cannot say
 * different things.
 */
export const PROJECT_LAYOUT = {
  ciWorkflow: {
    path: '.github/workflows/main.yml',
    description:
      'The CI workflow the setup writes, which `vulnerability fix` starts on its branch.',
  },
  workspace: {
    path: 'pnpm-workspace.yaml',
    description:
      'Its `packages` patterns make a project a monorepo, and name its packages, the copy of the fitness functions left out (a folder with a `fitness.copy.json`). `vulnerability fix` writes its `overrides` there, and the fixes younger than the release age in `minimumReleaseAgeExclude`.',
  },
  lockFile: {
    path: 'pnpm-lock.yaml',
    description: "pnpm's lock file, which `vulnerability fix` resolves again with its overrides.",
  },
  vulnerabilityOverrides: {
    path: '.github/vulnerability-overrides.json',
    description:
      'The overrides `vulnerability fix` wrote: it removes those once nothing needs them, and never touches yours.',
  },
  skillsFolder: {
    path: 'skills',
    description:
      "The skills the package ships, one folder each; in a monorepo, each package's own `skills/` too. At each release, every `SKILL.md` there takes the release's version as its `metadata.version`, in the release commit.",
  },
} as const

export const CI_WORKFLOW_PATH = PROJECT_LAYOUT.ciWorkflow.path
export const WORKSPACE_PATH = PROJECT_LAYOUT.workspace.path
export const LOCK_FILE_PATH = PROJECT_LAYOUT.lockFile.path
export const VULNERABILITY_OVERRIDES_PATH = PROJECT_LAYOUT.vulnerabilityOverrides.path
export const SKILLS_FOLDER_PATH = PROJECT_LAYOUT.skillsFolder.path
