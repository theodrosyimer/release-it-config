/**
 * The folders `--changed` adds to a run (prd.json fitness/runner/changed-run): the scope of the work
 * tree's changes, derived from the project's layout, its importers and its pending lists.
 */
import { listImporters } from '@thyi/affected-files'

import { isCopy } from '#/helpers/copy-marker/copy-marker'
import { COPY_FOLDER } from '#/helpers/copy-record/copy-record'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { isLeftOut } from '#/helpers/left-out-folders/left-out-folders'
import { readWorkspacePackages } from '#/helpers/read-workspace-packages/read-workspace-packages'
import { isInstalled } from '#/runner/compose-checks/compose-checks'
import { deriveScope } from '#/runner/derive-scope/derive-scope'
import { getPendingListPath } from '#/runner/fitness-config/fitness-config'
import { readLayout } from '#/runner/read-layout/read-layout'
import { readPendingList } from '#/runner/read-pending-list/read-pending-list'

const CONTEXT_INDEPENDENCE = 'maintainability/modularity/context-independence'

// The files the project's context independence list holds for a reach into another context
const readPendingReaches = async (root: string): Promise<Array<string>> => {
  // A project with no context holds none to reach into
  if (!isInstalled(CONTEXT_INDEPENDENCE)) return []
  const { CONTEXT_INDEPENDENCE_RULES } =
    await import('#/maintainability/modularity/context-independence/context-independence/context-independence')

  return readPendingList(
    root,
    getPendingListPath(CONTEXT_INDEPENDENCE),
    CONTEXT_INDEPENDENCE,
    CONTEXT_INDEPENDENCE_RULES,
  )
    .entries.filter(
      ({ rule }) =>
        rule === 'maintainability/modularity/context-independence/reach-into-another-context',
    )
    .map(({ path }) => path)
}

/**
 * Whether a function may judge a changed file: none judges the setup's copy, nor a folder the run
 * leaves out as third-party.
 *
 * @param root - The project's root.
 * @param path - The file, from the root.
 */
export const isJudged = (root: string, path: string): boolean =>
  !isLeftOut(root, path) && !(isInScope([COPY_FOLDER], path) && isCopy(root, COPY_FOLDER))

/**
 * The folders a run on some changes reads.
 *
 * @param root - The project's root.
 * @param changed - The changed files, each from the root.
 */
export const readChangedScope = async (
  root: string,
  changed: ReadonlyArray<string>,
): Promise<Array<string>> =>
  deriveScope({
    changed,
    ...readLayout(root),
    packages: readWorkspacePackages(root).map(({ path }) => path),
    pendingReaches: await readPendingReaches(root),
    findImporters: (targets) => listImporters(root, targets),
  })
