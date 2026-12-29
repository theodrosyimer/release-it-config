/**
 * The folders a run leaves out, the third-party ones its configuration names (prd.json
 * fitness/runner/third-party-folders), for as long as it lasts: every reader of the project's files
 * and packages asks here, so no function is given one.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'

type LeftOut = { readonly root: string; readonly folders: ReadonlyArray<string> }

const runs = new AsyncLocalStorage<LeftOut>()

/**
 * Runs what reads a project with some of its folders left out.
 *
 * @param root - The project's root: another project read in the same run keeps its own folders.
 * @param folders - The folders, each from the root.
 * @param run - What reads the project.
 */
export const leaveFoldersOut = async <Result>(
  root: string,
  folders: ReadonlyArray<string>,
  run: () => Promise<Result>,
): Promise<Result> => runs.run({ root, folders }, run)

/**
 * The folders the run in progress leaves out of a project.
 *
 * @param root - The project's root.
 */
export const getLeftOutFolders = (root: string): ReadonlyArray<string> => {
  const leftOut = runs.getStore()

  return leftOut?.root === root ? leftOut.folders : []
}

/**
 * Whether the run in progress leaves a file or a folder of a project out.
 *
 * @param root - The project's root.
 * @param path - The file or the folder, from the root.
 */
export const isLeftOut = (root: string, path: string): boolean =>
  isInScope(getLeftOutFolders(root), path)
