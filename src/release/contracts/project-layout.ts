/**
 * Where the setup reads and writes in a project, each path from the project's root. The command
 * reads them from here, and the contract records them, so the contract reference and the program
 * cannot say different things.
 */
export const PROJECT_LAYOUT = {
  releaseConfiguration: {
    path: ".release-it.json",
    description:
      "release-it's configuration, which the setup writes: it extends the shared configuration installed in node_modules, and keeps the project's own `before:init` checks.",
  },
  otherReleaseConfigurations: {
    paths: [
      ".release-it.js",
      ".release-it.cjs",
      ".release-it.mjs",
      ".release-it.ts",
      ".release-it.yaml",
      ".release-it.yml",
      ".release-it.toml",
      ".release-it.json5",
      ".release-it.jsonc",
    ],
    description:
      "Every other file release-it reads its configuration from: one makes the setup refuse, since release-it would merge it with the one the setup writes.",
  },
  packageJson: {
    path: "package.json",
    description:
      "Tells the release target; its `packageManager` moves to the setup's own pnpm when it names an older one or none; gains the `release` and `release:dry` scripts and release-it's development dependencies; a `release-it` key, which release-it would merge too, makes the setup refuse.",
  },
  releaseWorkflow: {
    path: ".github/workflows/release.yml",
    description:
      "The release workflow, the owner's template for the target. It runs after the project's CI workflow, which a project needs to be set up.",
  },
  workflowsFolder: {
    path: ".github/workflows",
    description:
      "Where the setup looks for the CI workflow the release runs after (one that runs on push and on pull requests), and for the action digests the project already pins; in each workflow but the release workflow, a step that runs `pnpm install --frozen-lockfile` comes to run `pnpm ci`.",
  },
  oxfmtConfiguration: {
    path: ".oxfmtrc.json",
    description:
      "When the project holds it, CHANGELOG.md joins its `ignorePatterns`: release-it writes the changelog in a form the format check refuses.",
  },
  prettierIgnore: {
    path: ".prettierignore",
    description:
      "In a project that uses Prettier, CHANGELOG.md joins it, for the same reason; the setup writes the file when it is absent.",
  },
  changelog: {
    path: "CHANGELOG.md",
    description: "The changelog release-it writes at each release.",
  },
  workspace: {
    path: "pnpm-workspace.yaml",
    description:
      "A monorepo: its `packages` patterns name the workspace packages. Opted in to npm, the ones that are not private publish at the root's one version; all private, the repository makes one GitHub release.",
  },
  nodeVersion: {
    path: ".nvmrc",
    description:
      "The Node version the release workflow sets up (`node-version-file: .nvmrc`). A project without one gets the setup's own, the latest Node, which Renovate keeps current; one the project has is kept.",
  },
  preCommitHook: {
    path: ".githooks/pre-commit",
    description:
      "In a project that has no pre-commit hook, the setup writes one that runs the single-line `pnpm` checks its CI workflow runs (its installs left out) and refuses the commit when one rewrote a tracked file, naming it: a step that rewrites files (a formatter's write mode) never fails in CI, where it should be a check; and package.json's `prepare` points git at `.githooks`; the hook is the project's own to change after.",
  },
  otherPreCommitHooks: {
    paths: [
      ".husky/pre-commit",
      "lefthook.yml",
      "lefthook.yaml",
      "lefthook.json",
      ".lefthook.yml",
      ".lefthook.yaml",
      ".pre-commit-config.yaml",
      ".git/hooks/pre-commit",
    ],
    description:
      "A hook the project already has, as git's `core.hooksPath` or package.json's `simple-git-hooks` also tell: the setup writes none then, and leaves it as it is.",
  },
} as const;

export const RELEASE_CONFIGURATION_PATH = PROJECT_LAYOUT.releaseConfiguration.path;
export const OTHER_RELEASE_CONFIGURATION_PATHS = PROJECT_LAYOUT.otherReleaseConfigurations.paths;
export const PACKAGE_JSON_PATH = PROJECT_LAYOUT.packageJson.path;
export const RELEASE_WORKFLOW_PATH = PROJECT_LAYOUT.releaseWorkflow.path;
export const WORKFLOWS_FOLDER_PATH = PROJECT_LAYOUT.workflowsFolder.path;
export const OXFMT_CONFIGURATION_PATH = PROJECT_LAYOUT.oxfmtConfiguration.path;
export const PRETTIER_IGNORE_PATH = PROJECT_LAYOUT.prettierIgnore.path;
export const CHANGELOG_PATH = PROJECT_LAYOUT.changelog.path;
export const NODE_VERSION_PATH = PROJECT_LAYOUT.nodeVersion.path;
export const PRE_COMMIT_HOOK_PATH = PROJECT_LAYOUT.preCommitHook.path;
export const OTHER_PRE_COMMIT_HOOK_PATHS = PROJECT_LAYOUT.otherPreCommitHooks.paths;
