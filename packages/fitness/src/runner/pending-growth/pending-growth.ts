/**
 * The growth check (prd.json fitness/runner/pending-growth): a pending list only shrinks, so an entry
 * the setup did not record was added by hand, and hides a failure that is to be fixed. It reads the
 * lists, the record and the project's files, never git's history: a shallow clone gives the same answer.
 */
import { COPY_MARKER } from '#/helpers/copy-marker/copy-marker'
import { COPY_FOLDER, splitByRecord } from '#/helpers/copy-record/copy-record'
import type { ListedFailure } from '#/helpers/copy-record/copy-record'
import type { AtRisk, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id. */
export const PENDING_GROWTH_RULES = [
  'runner/pending-growth/entry-added',
  'runner/pending-growth/record-missing',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first: a failure listed by hand is
 * one no run verifies, ISO/IEC/IEEE 32675:2022, 3.1, and a list is a configuration item of the project.
 */
export const PENDING_GROWTH_CHARACTERISTICS_BY_RULE = {
  'runner/pending-growth/entry-added': [
    'delivery.verification',
    'delivery.configuration-management',
  ],
  'runner/pending-growth/record-missing': [
    'delivery.verification',
    'delivery.configuration-management',
  ],
} as const satisfies Record<(typeof PENDING_GROWTH_RULES)[number], AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PENDING_GROWTH_INPUTS = [
  { input: 'the pending lists', emptyScenarios: ['Lists that hold nothing'] },
  { input: "the setup's record", emptyScenarios: ['Lists with no record'] },
] as const

const SEE = 'rules/new-convention-ships-with-its-check.md'

export type PendingGrowthInput = {
  /** The entries the setup recorded, one `<rule> <path>` each; none when it recorded none. */
  readonly recorded: ReadonlyArray<string> | undefined
  /** Every entry of the project's pending lists, with the list that names it. */
  readonly entries: ReadonlyArray<ListedFailure & { readonly list: string }>
  /** Whether the project holds a file or a folder, from its root. */
  readonly exists: (path: string) => boolean
}

/** The failures of the entries nobody but the setup may add, or of a record that says nothing. */
export const getGrowthFailures = ({
  recorded,
  entries,
  exists,
}: PendingGrowthInput): Array<Failure> => {
  if (entries.length === 0) return []

  if (recorded === undefined)
    return [
      createRuleFailure(PENDING_GROWTH_CHARACTERISTICS_BY_RULE, {
        rule: 'runner/pending-growth/record-missing',
        path: `${COPY_FOLDER}/${COPY_MARKER}`,
        problem:
          'it holds no record of the listed failures, so nothing says which were added by hand',
        fix: "run fitness's setup again, which writes the record",
        see: SEE,
      }),
    ]

  return splitByRecord(recorded, entries, exists).added.map(({ list, rule, path }) =>
    createRuleFailure(PENDING_GROWTH_CHARACTERISTICS_BY_RULE, {
      rule: 'runner/pending-growth/entry-added',
      path: list,
      problem: `it lists ${rule} for ${path}, which the setup did not record: only the setup adds an entry, for what a new convention finds`,
      fix: 'fix that failure, then remove its entry',
      see: SEE,
    }),
  )
}
