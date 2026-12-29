/** The folder of the package that holds each file of a project. */
import type { PackageManifest } from '#/runner/check/check'

/**
 * A finder of the folder of the package that holds a file, from the root, ended by a slash; empty for
 * the root's package and for a file no package holds.
 *
 * @param packages - The project's packages, each its folder and its package.json.
 */
export const createFindPackageFolder = (
  packages: ReadonlyArray<PackageManifest>,
): ((path: string) => string) => {
  // The deepest first, so a package inside another holds its own files
  const folders = packages
    .map(({ path }) => (path === '.' ? '' : `${path}/`))
    .toSorted((first, second) => second.length - first.length)

  return (path) => folders.find((folder) => path.startsWith(folder)) ?? ''
}
