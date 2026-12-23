/** The LICENSE file beside a package's package.json. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// The names npm ships whatever files says, as its documentation of files gives them
const NAMES = ['LICENSE', 'LICENSE.md', 'LICENCE', 'LICENCE.md']

/**
 * Reads the licence a package holds.
 *
 * @param root - The project's root.
 * @param folder - The package's folder, from the root.
 */
export const readLicence = (root: string, folder: string): string | undefined => {
  const file = NAMES.map((name) => join(root, folder, name)).find((path) => existsSync(path))

  return file === undefined ? undefined : readFileSync(file, 'utf8')
}
