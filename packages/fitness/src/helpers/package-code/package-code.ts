/**
 * The code of a package: the TypeScript and JavaScript files under its src/, its tests among them, as
 * the functions that judge each file of it alone read them (maintainability/modularity/barrel-files and
 * maintainability/testability/test-mocks).
 */
import { posix } from 'node:path'

import type { Package } from '#/runner/check/check'

const CODE = /\.(?:tsx?|js|mjs|mts|cts)$/

/**
 * Whether a file is code under a package's src/.
 *
 * @param folder - The package's folder, from the project's root, `.` for the root's own package.
 * @param path - The file, from the project's root.
 */
export const isPackageCode = (folder: string, path: string): boolean =>
  path.startsWith(`${posix.join(folder, 'src')}/`) && CODE.test(path)

/** Whether a package holds code under its src/. */
export const holdsCode = ({ path: folder, files }: Package): boolean =>
  files.some((path) => isPackageCode(folder, path))
