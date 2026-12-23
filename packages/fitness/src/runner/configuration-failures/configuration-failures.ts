/**
 * The failures of a configuration that breaks its schema (prd.json fitness/runner/command-line and
 * fitness/setup/configuration), one per issue, each a record as every function's failures are: its
 * path the field at fault, a JSON Pointer inside the file.
 */
import type { AtRisk, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** An issue of the configuration, as its schema reports it. */
export type ConfigurationIssue = {
  readonly path: ReadonlyArray<PropertyKey>
  readonly message: string
}

const RULE = 'runner/configuration/field-invalid'

// What the functions run with is no longer what the project's owner configured, ISO/IEC/IEEE
// 32675:2022, 3.1
const CHARACTERISTICS_BY_RULE = {
  [RULE]: ['delivery.configuration-management'],
} as const satisfies Record<typeof RULE, AtRisk>

// A JSON Pointer to a field (RFC 6901, §3); nothing for the whole file
const toPointer = (path: ReadonlyArray<PropertyKey>): string => {
  if (path.length === 0) return ''
  const steps = path.map((key) => String(key).replaceAll('~', '~0').replaceAll('/', '~1'))

  return `#/${steps.join('/')}`
}

/**
 * The failures of a configuration's issues.
 *
 * @param file - The file the configuration was read from, as the caller names it.
 * @param issues - What its schema refused.
 */
export const getConfigurationFailures = (
  file: string,
  issues: ReadonlyArray<ConfigurationIssue>,
): Array<Failure> =>
  issues.map(({ path, message }) =>
    createRuleFailure(CHARACTERISTICS_BY_RULE, {
      rule: RULE,
      path: `${file}${toPointer(path)}`,
      problem: message,
      see: 'the configuration schema, which fitness config schema answers',
    }),
  )
