/**
 * The configuration of a project that holds none and gives none (prd.json
 * fitness/setup/configuration): what its packages declare, the schema's defaults for the rest. The
 * setup writes it once; the project owns it from then on, and changes what the facts misread.
 */
import { declaresNest, shipsReact } from '#/helpers/package-facts/package-facts'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import { fitnessConfigSchema } from '#/runner/fitness-config/fitness-config'
import type { FitnessConfig } from '#/runner/fitness-config/fitness-config'

// Where a separate frontend team's code lives (code-architecture, Option B)
const FRONTEND_PACKAGE = 'packages/frontend'

/**
 * Derives a project's configuration from its packages.
 *
 * @param root - The project's root.
 */
export const deriveConfiguration = (root: string): FitnessConfig => {
  const packages = readPackageManifests(root)
  const [app, ...others] = packages.filter(declaresNest)
  const team = packages.some(({ path }) => path === FRONTEND_PACKAGE)
    ? 'separate-teams'
    : 'one-team'

  return fitnessConfigSchema.parse({
    frontend: packages.some(shipsReact) ? team : 'none',
    // Several NestJS apps leave the choice to the project: the default stands
    ...(app !== undefined && others.length === 0 && { compositionRoot: app.path }),
  })
}
