/**
 * The one reader of every function's pending list (prd.json fitness/runner/read-pending-list;
 * naming-rules.decisions.json, pending-list-read-by-the-runner): a JSON list of { rule, path }
 * entries, each rule one of the function's, so each function takes its list as data.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { parseJson } from '#/helpers/parse-json/parse-json'
import type { AtRisk, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this reader, each failure's stable id. */
export const READ_PENDING_LIST_RULES = ['runner/read-pending-list/invalid-pending-list'] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (check.decisions.json, characteristic-set): a pending list is a configuration
 * item of the project, ISO/IEC/IEEE 32675:2022, 3.1.
 */
export const READ_PENDING_LIST_CHARACTERISTICS_BY_RULE = {
  'runner/read-pending-list/invalid-pending-list': ['delivery.configuration-management'],
} as const satisfies Record<(typeof READ_PENDING_LIST_RULES)[number], AtRisk>

/** The inputs this reader reads, each with the scenarios where it reads nothing. */
export const READ_PENDING_LIST_INPUTS = [
  { input: 'the pending list', emptyScenarios: ['A missing pending list'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry<Rule extends string> = { readonly rule: Rule; readonly path: string }

/** What the reader gives: the list's entries, or the failure that says why it could not read them. */
export type PendingListRead<Rule extends string> = {
  readonly entries: ReadonlyArray<PendingEntry<Rule>>
  readonly failures: ReadonlyArray<Failure>
}

/**
 * A function's pending list.
 *
 * @param root - The project's root.
 * @param path - The list's path, from the root.
 * @param name - The function's name, `<characteristic>/<subcharacteristic>/<function>`.
 * @param rules - The function's rules, the only ones an entry may name, each starting with its
 *   name, so a rule of another function fails to compile (prd.json
 *   fitness/architecture/function-folders).
 */
export const readPendingList = <Name extends string, Rule extends `${Name}/${string}`>(
  root: string,
  path: string,
  name: Name,
  rules: ReadonlyArray<Rule>,
): PendingListRead<Rule> => {
  const listSchema = z.array(z.object({ rule: z.enum(rules), path: z.string() }))
  const file = join(root, path)
  // An absent list holds no text, which is no JSON
  const read = listSchema.safeParse(parseJson(existsSync(file) ? readFileSync(file, 'utf8') : ''))

  if (read.success) return { entries: read.data, failures: [] }

  return {
    entries: [],
    failures: [
      createRuleFailure(READ_PENDING_LIST_CHARACTERISTICS_BY_RULE, {
        rule: 'runner/read-pending-list/invalid-pending-list',
        path,
        problem: `it is missing, not JSON, or not a list of entries each naming a rule of ${name} and a path`,
        fix: 'write it as a JSON list of { "rule", "path" } entries, [] when none',
        see: 'rules/new-convention-ships-with-its-check.md',
      }),
    ],
  }
}
