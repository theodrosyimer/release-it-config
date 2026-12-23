/**
 * The sources a package owns, read by the functions that check a project package by package
 * (security/integrity/negative-space-test, security/integrity/replay-oracle-test): a source belongs
 * to the nearest package that holds it, so the root package owns what no member holds.
 */
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { PackageManifest } from '#/runner/check/check'

/**
 * The sources whose nearest package is the one given.
 *
 * @param folder - The package's folder, from the project's root; `.` for the root package.
 * @param packages - Every package of the project, those a function does not apply to among them.
 * @param sources - The project's sources, each path from the project's root.
 */
export const getOwnSources = <Source extends { readonly path: string }>(
  folder: string,
  packages: ReadonlyArray<PackageManifest>,
  sources: ReadonlyArray<Source>,
): Array<Source> => {
  // The packages inside this one
  const inner = packages
    .map(({ path }) => path)
    .filter((path) => path !== folder && isInScope([folder], path))

  return sources.filter(
    ({ path }) => isInScope([folder], path) && !inner.some((nested) => isInScope([nested], path)),
  )
}

/** How a failure names a package: by its folder, or as the root package. */
export const getPackageLabel = (folder: string): string =>
  folder === '.' ? 'the root package' : folder
