/**
 * The project's files a function judges beside its TypeScript sources (prd.json
 * fitness/runner/read-files): the ones git lists, whatever package holds them, and the package.json
 * of each package.
 */
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

import { dropCopies } from '#/helpers/copy-marker/copy-marker'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import type { Source } from '#/runner/read-sources/read-sources'

const readText = (root: string, path: string): Source => ({
  path,
  text: readFileSync(join(root, path), 'utf8'),
})

/**
 * The files git lists, the setup's copy left out.
 *
 * @param root - The project's root, inside a git work tree.
 * @param includes - Whether a file's path is one to read: its text is read only then.
 */
export const readFiles = (root: string, includes: (path: string) => boolean): Array<Source> =>
  dropCopies(listFilesOnDisk(root))
    .filter(includes)
    .toSorted()
    .map((path) => readText(root, path))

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
    .map((path) => readText(root, path))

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
