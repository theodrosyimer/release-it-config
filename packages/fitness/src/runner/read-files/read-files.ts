/**
 * The project's files a function judges beside its TypeScript sources (prd.json
 * fitness/runner/read-files): the ones git lists, whatever package holds them, and the package.json
 * of each package.
 */
import { join, posix } from 'node:path'

import { dropCopies } from '#/helpers/copy-marker/copy-marker'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { isPackageCode } from '#/helpers/package-code/package-code'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import { readText } from '#/helpers/read-text/read-text'
import type { Source } from '#/runner/read-sources/read-sources'

const readSource = (root: string, path: string, read = readText): Source => ({
  path,
  text: read(join(root, path)),
})

/**
 * The files git lists, the setup's copy left out.
 *
 * @param root - The project's root, inside a git work tree.
 * @param includes - Whether a file's path is one to read: its text is read only then.
 * @param read - How a file's text is read: a port, so a test can count the files read.
 */
export const readFiles = (
  root: string,
  includes: (path: string) => boolean,
  read?: (file: string) => string,
): Array<Source> =>
  dropCopies(listFilesOnDisk(root))
    .filter(includes)
    .toSorted()
    .map((path) => readSource(root, path, read))

/**
 * The code under each package's src/, its tests among them.
 *
 * @param root - The project's root, inside a git work tree.
 * @param includes - Whether a file's path is one to read: its text is read only then.
 */
export const readPackageCode = (
  root: string,
  includes: (path: string) => boolean,
): Array<Source> => {
  const packages = readPackageManifests(root)

  return readFiles(
    root,
    (path) => packages.some((holder) => isPackageCode(holder.path, path)) && includes(path),
  )
}

/**
 * The package.json of each package of the project, never one the workspace does not list.
 *
 * @param root - The project's root.
 * @param includes - Whether a file's path is one to read.
 */
export const readManifestFiles = (
  root: string,
  includes: (path: string) => boolean,
): Array<Source> =>
  readPackageManifests(root)
    .map(({ path }) => posix.join(path, 'package.json'))
    .filter(includes)
    .map((path) => readSource(root, path))

/**
 * The files git lists, their texts left empty: for a function that judges a file by its path, which
 * may be no text.
 *
 * @param root - The project's root, inside a git work tree.
 * @param includes - Whether a file's path is one to list.
 */
export const listFiles = (root: string, includes: (path: string) => boolean): Array<Source> =>
  dropCopies(listFilesOnDisk(root))
    .filter(includes)
    .map((path) => ({ path, text: '' }))
