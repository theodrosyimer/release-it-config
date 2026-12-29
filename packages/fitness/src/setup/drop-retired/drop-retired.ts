/**
 * What an earlier fitness wrote into a project and this one no longer reads (prd.json
 * fitness/setup/configuration and fitness/setup/pending-lists): a key of its configuration, which the
 * schema would refuse, and the entries of a rule that is gone, which make the whole list unreadable.
 */
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { parseJson } from '#/helpers/parse-json/parse-json'
import { CONFIGURATION_PATH } from '#/runner/fitness-config/fitness-config'

// test-names reads the tests from Vitest, no longer from a folder of reports; the contexts and the
// composition roots are found by their location
const RETIRED_KEYS: ReadonlySet<string> = new Set([
  'testReports',
  'contextHomes',
  'compositionRoot',
])

const RETIRED_RULES: ReadonlySet<string> = new Set([
  'requirements/traceability/test-names/no-test-project-named',
  'requirements/traceability/test-names/missing-test-report',
  'requirements/traceability/test-names/invalid-test-report',
  // The rules workspace architecture held. Context independence, barrel files, test mocks and contract
  // boundary took those on code, and each, new to the project, lists what it finds: no failure is lost.
  // The others read a compiler graph and the configured contexts, which nothing reads any more
  ...[
    'reach-into-another-context',
    'barrel-file',
    're-export',
    'members-src-empty',
    'module-mock',
    'function-mock-outside-a-component-test',
    'contracts-name-a-domain-type',
    'root-tsconfig-missing',
    'member-missing-from-graph',
    'no-context-home-named',
    'context-home-missing',
    'graph-resolved-nothing',
  ].map((rule) => `maintainability/modularity/workspace-architecture/${rule}`),
])

const configurationSchema = z.record(z.string(), z.unknown())

const listSchema = z.array(z.looseObject({ rule: z.string() }))

const writeJson = (path: string, value: unknown): void => {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** A configuration without the keys fitness no longer reads, as its schema then judges it. */
export const withoutRetiredKeys = (configuration: unknown): unknown => {
  const parsed = configurationSchema.safeParse(configuration)

  if (!parsed.success) return configuration

  return Object.fromEntries(Object.entries(parsed.data).filter(([key]) => !RETIRED_KEYS.has(key)))
}

/** Removes the keys from a project's configuration; one that holds none is left as it is. */
export const dropRetiredKeys = (root: string): void => {
  const configFile = join(root, CONFIGURATION_PATH)
  const configuration = existsSync(configFile)
    ? configurationSchema.safeParse(parseJson(readFileSync(configFile, 'utf8')))
    : undefined

  if (configuration?.success === true) {
    const entries = Object.entries(configuration.data)
    const kept = entries.filter(([key]) => !RETIRED_KEYS.has(key))

    if (kept.length < entries.length) writeJson(configFile, Object.fromEntries(kept))
  }
}

/** Removes the rules' entries from a project's pending lists; a list that holds none is left as it is. */
export const dropRetiredRules = (root: string): void => {
  for (const path of globSync('.fitness/pending/**/*.json', { cwd: root })) {
    const list = listSchema.safeParse(parseJson(readFileSync(join(root, path), 'utf8')))

    if (!list.success) continue
    const kept = list.data.filter(({ rule }) => !RETIRED_RULES.has(rule))

    if (kept.length < list.data.length) writeJson(join(root, path), kept)
  }
}
