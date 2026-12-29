/**
 * Where a project's contexts are composed (prd.json fitness/runner/project-composition), found by
 * location alone: no configuration names an app.
 */
import type { Package } from '#/runner/check/check'
import { findContexts } from '#/runner/project-contexts/project-contexts'

/**
 * The composition roots of a project, each a package's folder from its root: every app, or, in a
 * project with none, each package that holds contexts, the root of its own.
 *
 * @param packages - The project's packages, each with its own files.
 */
export const findCompositionRoots = (packages: ReadonlyArray<Package>): Array<string> => {
  const apps = packages.filter(({ path }) => path.startsWith('apps/'))
  const roots =
    apps.length > 0
      ? apps
      : packages.filter((applied) => findContexts([applied]).contexts.length > 0)

  return roots.map(({ path }) => path)
}
