/**
 * The contract of the @thyi/test-config a project installs, read from its own copy: the scripts its
 * setup wrote there, so the CI workflow runs them by the names that copy gives (owner, 2026-12-21:
 * read from the project, the setup never running test-config's own). None when the project
 * installs none.
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  type TestConfigContract,
  testConfigContractSchema,
} from '#/release/slices/set-up-project/test-config-contract'

const PACKAGE = '@thyi/test-config'

export const readTestConfigContract = async (
  root: string,
): Promise<TestConfigContract | undefined> => {
  if (!existsSync(join(root, 'node_modules', PACKAGE, 'package.json'))) return undefined
  const entry = createRequire(join(root, 'package.json')).resolve(PACKAGE)
  const contract: unknown = await import(pathToFileURL(entry).href)

  return testConfigContractSchema.parse(contract)
}
