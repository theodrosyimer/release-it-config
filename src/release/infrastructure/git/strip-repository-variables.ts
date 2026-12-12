/**
 * The environment a git command gets, without the variables that point git at a repository: a
 * git hook runs with them set to its own repository (`GIT_INDEX_FILE`, and `GIT_DIR` in some
 * hooks), so a git command run from it inside another folder would read, and write, the hook's
 * repository instead of the folder's. Without them, git finds the repository from the folder it
 * runs in.
 */

/** What `git rev-parse --local-env-vars` prints (git 2.56.0). */
const REPOSITORY_VARIABLES = new Set([
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_CONFIG',
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_COUNT',
  'GIT_OBJECT_DIRECTORY',
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_GRAFT_FILE',
  'GIT_INDEX_FILE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE',
  'GIT_PREFIX',
  'GIT_SHALLOW_FILE',
  'GIT_COMMON_DIR',
])

export const stripRepositoryVariables = (environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(environment).filter(([name]) => !REPOSITORY_VARIABLES.has(name)),
  )
