/**
 * The functions a project needs (prd.json fitness/setup/copy), read from its files at each setup and
 * never stored: those that apply to a package of it, by their appliesTo and the owner's overrides,
 * and those that apply to every package. A run reads the same facts, so a function the project comes
 * to need later is named there.
 */
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import { composeCheck } from '#/runner/compose-checks/compose-checks'
import { FUNCTION_NAMES } from '#/runner/fitness-config/fitness-config'
import type { FitnessConfig, FunctionName } from '#/runner/fitness-config/fitness-config'
import { getPackages } from '#/runner/run-checks/run-checks'

/**
 * Chooses the functions to install in a project.
 *
 * @param root - The project's root.
 * @param config - The project's configuration, as its schema parsed it.
 */
export const chooseFunctions = (root: string, config: FitnessConfig): Array<FunctionName> => {
  const applicability = { packages: readPackages(root), overrides: config.overrides }

  return FUNCTION_NAMES.filter(
    (name) => getPackages(composeCheck(config, name), applicability)?.length !== 0,
  )
}
