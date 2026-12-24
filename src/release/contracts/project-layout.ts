/**
 * Where the setup reads and writes in a project, each path from the project's root. The command
 * reads them from here, and the contract records them, so the contract reference and the program
 * cannot say different things.
 */
export const PROJECT_LAYOUT = {
  releaseConfiguration: {
    path: '.release-it.json',
    description:
      "release-it's configuration. It extends the shared one, installed in node_modules, and keeps the project's own `before:init` checks.",
  },
  otherReleaseConfigurations: {
    paths: [
      '.release-it.js',
      '.release-it.cjs',
      '.release-it.mjs',
      '.release-it.ts',
      '.release-it.yaml',
      '.release-it.yml',
      '.release-it.toml',
      '.release-it.json5',
      '.release-it.jsonc',
    ],
    description:
      'The other files release-it reads a configuration from. The setup refuses a project that has one, because release-it would mix it with `.release-it.json`.',
  },
  packageJson: {
    path: 'package.json',
    description:
      "Tells the setup what kind of project it is. It gains the release scripts, release-it's development dependencies, and a recent pnpm. A `release-it` key in it is refused. Its `release-it-config.checkedDocuments` lists the documents a check of the project reads, each the plain path of a file or a folder, never a pattern, its names made of letters, digits, `.`, `_`, `@` and `-`: a file whose name holds a space or an accent is named by its folder.",
  },
  releaseWorkflow: {
    path: '.github/workflows/release.yml',
    description:
      "My release workflow, for the project's target. It runs after CI passes on `main`, and releases the commit CI tested, with the documents pushed after it when the CI workflow is mine.",
  },
  ciWorkflow: {
    path: '.github/workflows/main.yml',
    description:
      "My CI workflow, for a project that has none. A push to `main` that changes documents alone does not run it: `docs/`, `plan.md`, `handoff.md` and `AGENTS.md`, but for `docs/contract-reference.md`, `docs/rules/`, `docs/adr/`, what the package publishes of them (its `files`, or every one when it publishes with none), and `checkedDocuments`; a `docs/` that holds a package always runs it. Its first line says the setup wrote it: a later run updates it, and keeps the versions its actions are pinned at. A CI workflow without that line is the project's own, and is kept; with `--ci-only`, it is replaced once `--allow-destructive` names it.",
  },
  contractFile: {
    path: 'contract.json',
    description:
      "`@thyi/contract`'s. When it exists and the project installs `@thyi/contract`, the CI workflow the setup writes also runs `contract reference check`.",
  },
  fitnessConfiguration: {
    path: 'fitness.config.json',
    description:
      "fitness's. When a monorepo's root holds it, the CI workflow the setup writes also runs `fitness project check`.",
  },
  workflowsFolder: {
    path: '.github/workflows',
    description:
      'Where the setup looks for the CI workflow: one that runs on push and on pull requests. The release workflow uses the action versions pinned there. In these workflows, `pnpm install --frozen-lockfile` becomes `pnpm ci`.',
  },
  oxfmtConfiguration: {
    path: '.oxfmtrc.json',
    description:
      'When it exists, CHANGELOG.md is added to its `ignorePatterns`: the format check refuses the way release-it writes it.',
  },
  oxfmtConfigurationModule: {
    path: 'oxfmt.config.ts',
    description:
      'The same, for the configuration `oxc-config project setup` writes, printed as `oxfmt --check` accepts it.',
  },
  prettierIgnore: {
    path: '.prettierignore',
    description:
      'The same, for a project that uses Prettier. The setup creates the file when it is missing.',
  },
  changelog: {
    path: 'CHANGELOG.md',
    description: 'The changelog. release-it updates it at each release.',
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
  vulnerabilityFixWorkflow: {
    path: '.github/workflows/vulnerability-fix.yml',
    description:
      'Runs `vulnerability fix` each day. The setup writes it where it writes the CI workflow, which it starts. Its first line says the setup wrote it: a later run updates it, and keeps the versions its actions are pinned at.',
  },
  vulnerabilityOverrides: {
    path: '.github/vulnerability-overrides.json',
    description:
      'The overrides `vulnerability fix` wrote: it removes those once nothing needs them, and never touches yours.',
  },
  skillsFolder: {
    path: 'skills',
    description:
      "The skills the package ships, one folder each. At each release, every `SKILL.md` there takes the package's new version as its `metadata.version`, in the release commit.",
  },
  nodeVersion: {
    path: '.nvmrc',
    description:
      "The Node version the workflows use (`node-version-file: .nvmrc`). The setup writes the latest one when the file is missing, and keeps the project's otherwise. Renovate keeps it current.",
  },
} as const

export const RELEASE_CONFIGURATION_PATH = PROJECT_LAYOUT.releaseConfiguration.path
export const OTHER_RELEASE_CONFIGURATION_PATHS = PROJECT_LAYOUT.otherReleaseConfigurations.paths
export const PACKAGE_JSON_PATH = PROJECT_LAYOUT.packageJson.path
export const RELEASE_WORKFLOW_PATH = PROJECT_LAYOUT.releaseWorkflow.path
export const CI_WORKFLOW_PATH = PROJECT_LAYOUT.ciWorkflow.path
export const CONTRACT_FILE_PATH = PROJECT_LAYOUT.contractFile.path
export const FITNESS_CONFIGURATION_PATH = PROJECT_LAYOUT.fitnessConfiguration.path
export const WORKFLOWS_FOLDER_PATH = PROJECT_LAYOUT.workflowsFolder.path
export const OXFMT_CONFIGURATION_PATH = PROJECT_LAYOUT.oxfmtConfiguration.path
export const OXFMT_CONFIGURATION_MODULE_PATH = PROJECT_LAYOUT.oxfmtConfigurationModule.path
export const PRETTIER_IGNORE_PATH = PROJECT_LAYOUT.prettierIgnore.path
export const CHANGELOG_PATH = PROJECT_LAYOUT.changelog.path
export const SKILLS_FOLDER_PATH = PROJECT_LAYOUT.skillsFolder.path
export const NODE_VERSION_PATH = PROJECT_LAYOUT.nodeVersion.path
export const WORKSPACE_PATH = PROJECT_LAYOUT.workspace.path
export const LOCK_FILE_PATH = PROJECT_LAYOUT.lockFile.path
export const VULNERABILITY_FIX_WORKFLOW_PATH = PROJECT_LAYOUT.vulnerabilityFixWorkflow.path
export const VULNERABILITY_OVERRIDES_PATH = PROJECT_LAYOUT.vulnerabilityOverrides.path
