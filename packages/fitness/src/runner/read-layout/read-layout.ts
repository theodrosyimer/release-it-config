/**
 * Where a project's contexts are and where they are composed, as every function that reads contexts
 * is given them (prd.json fitness/runner/project-contexts and project-composition).
 */
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import { createRunMemory } from '#/helpers/run-memory/run-memory'
import { findCompositionRoots } from '#/runner/project-composition/project-composition'
import { findContexts } from '#/runner/project-contexts/project-contexts'

/** Each a folder from the project's root. */
export type ProjectLayout = {
  readonly contexts: ReadonlyArray<string>
  readonly compositionRoots: ReadonlyArray<string>
}

// The layouts read so far by the check run in progress, by root
const remember = createRunMemory<ProjectLayout>()

/**
 * The layout of a project.
 *
 * @param root - The project's root, inside a git work tree.
 */
export const readLayout = (root: string): ProjectLayout =>
  remember(root, () => {
    const packages = readPackages(root)

    return {
      contexts: findContexts(packages).contexts,
      compositionRoots: findCompositionRoots(packages),
    }
  })
