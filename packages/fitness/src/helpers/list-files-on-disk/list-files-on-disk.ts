// The files git lists under a root that are still on disk, read by the checks that read the
// project's files (requirements/traceability/test-names)
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { listGitFiles } from '#/helpers/list-files-on-disk/git-listed-files'

/**
 * Lists the files git lists under a root, less those no longer on disk.
 *
 * @param root - The folder git lists, inside a git work tree.
 * @returns One path per file, relative to the root, as git prints them.
 */
export function listFilesOnDisk(root: string): Array<string> {
  // A tracked file deleted from disk stays listed until the deletion is staged; it holds nothing
  return listGitFiles(root).filter((file) => existsSync(join(root, file)))
}
