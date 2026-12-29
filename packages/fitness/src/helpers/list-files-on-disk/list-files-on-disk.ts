// The files git lists under a root that are still on disk, read by the checks that read the
// project's files (requirements/traceability/test-names)
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { isLeftOut } from '#/helpers/left-out-folders/left-out-folders'
import { listGitFiles } from '#/helpers/list-files-on-disk/git-listed-files'
import { createRunMemory, rememberDuring } from '#/helpers/run-memory/run-memory'

// The lists made so far by the check run in progress, by root
const remember = createRunMemory<ReadonlyArray<string>>()

/**
 * Runs a check run with the files of each root listed once, however many functions ask for them.
 * The lists live as long as the run.
 *
 * @param run - The check run: it writes no file of the project.
 */
export const listFilesOnce = async <Result>(run: () => Promise<Result>): Promise<Result> =>
  rememberDuring(run)

/**
 * Lists the files git lists under a root, less those no longer on disk and those of the folders the
 * run leaves out.
 *
 * @param root - The folder git lists, inside a git work tree.
 * @returns One path per file, relative to the root, as git prints them.
 */
export function listFilesOnDisk(root: string): ReadonlyArray<string> {
  const files = remember(root, () =>
    // A tracked file deleted from disk stays listed until the deletion is staged; it holds nothing
    listGitFiles(root).filter((file) => existsSync(join(root, file))),
  )

  return files.filter((file) => !isLeftOut(root, file))
}
