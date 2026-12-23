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

// test-names reads the tests from Vitest since 2026-12-22, no longer from a folder of reports
const RETIRED_KEYS: ReadonlySet<string> = new Set(['testReports'])

const RETIRED_RULES: ReadonlySet<string> = new Set([
  'requirements/traceability/test-names/no-test-project-named',
  'requirements/traceability/test-names/missing-test-report',
  'requirements/traceability/test-names/invalid-test-report',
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

/** Removes them from a project; a file that holds none is left as it is. */
export const dropRetired = (root: string): void => {
  const configFile = join(root, CONFIGURATION_PATH)
  const configuration = existsSync(configFile)
    ? configurationSchema.safeParse(parseJson(readFileSync(configFile, 'utf8')))
    : undefined

  if (configuration?.success === true) {
    const entries = Object.entries(configuration.data)
    const kept = entries.filter(([key]) => !RETIRED_KEYS.has(key))

    if (kept.length < entries.length) writeJson(configFile, Object.fromEntries(kept))
  }

  for (const path of globSync('fitness/pending/**/*.json', { cwd: root })) {
    const list = listSchema.safeParse(parseJson(readFileSync(join(root, path), 'utf8')))

    if (!list.success) continue
    const kept = list.data.filter(({ rule }) => !RETIRED_RULES.has(rule))

    if (kept.length < list.data.length) writeJson(join(root, path), kept)
  }
}
