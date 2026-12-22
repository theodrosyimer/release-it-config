/**
 * The contract of the @thyi/test-config a project installs, read from its own copy, so the CI
 * workflow runs the scripts that copy's setup wrote; test-config itself installs none, and its own
 * build is read. None for any other project that installs none.
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

import {
  type TestConfigContract,
  testConfigContractSchema,
} from '#/release/slices/set-up-project/test-config-contract'

const PACKAGE = '@thyi/test-config'

const manifestSchema = z.looseObject({ name: z.string().optional() })

// Whether the project is test-config, whose name resolves to its own build; a folder with no
// package.json is none, which the setup refuses
const isTestConfig = (root: string): boolean => {
  const path = join(root, 'package.json')

  return (
    existsSync(path) &&
    manifestSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).name === PACKAGE
  )
}

export const readTestConfigContract = async (
  root: string,
): Promise<TestConfigContract | undefined> => {
  if (!isTestConfig(root) && !existsSync(join(root, 'node_modules', PACKAGE, 'package.json')))
    return undefined

  const entry = createRequire(join(root, 'package.json')).resolve(PACKAGE)
  const contract: unknown = await import(pathToFileURL(entry).href)

  return testConfigContractSchema.parse(contract)
}
