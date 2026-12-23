/**
 * Stryker static mutants (prd.json fitness/delivery/verification/stryker-static-mutants): Every Stryker configuration resolves ignoreStatic to true: a static mutant reruns every test of the package, and its rule is held by a test of its own.
 */

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const STRYKER_STATIC_MUTANTS_RULES = [
  'delivery/verification/stryker-static-mutants/static-mutants-run',
  'delivery/verification/stryker-static-mutants/pending-entry-fixed',
  'delivery/verification/stryker-static-mutants/no-file-read',
] as const

type StrykerStaticMutantsRule = (typeof STRYKER_STATIC_MUTANTS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (stryker-static-mutants.decisions.json, checklist-characteristic).
 */
export const STRYKER_STATIC_MUTANTS_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/stryker-static-mutants/static-mutants-run': [
    'delivery.verification',
    'performance-efficiency.time-behaviour',
  ],
  'delivery/verification/stryker-static-mutants/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/stryker-static-mutants/no-file-read': ['delivery.verification'],
} as const satisfies Record<StrykerStaticMutantsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const STRYKER_STATIC_MUTANTS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface StrykerStaticMutantsInput extends JudgedInput<StrykerStaticMutantsRule> {
  /** What each configuration resolves ignoreStatic to, by its path; none for one that cannot be imported. */
  readonly settings: ReadonlyMap<string, unknown>
}

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE =
  'edec packages/gates/src/pipeline/mutation-cadence-faults/ (MUT-GAT-003); Stryker documentation, ignoreStatic'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'static-mutants-run': 'no Stryker configuration could be imported' } as const

type ContentRule = keyof typeof NOTHING_READ

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { settings }: StrykerStaticMutantsInput,
): Judgement<ContentRule> => {
  const read = sources.filter(({ path }) => settings.has(path))

  return {
    breaches: read
      .map(({ path }) => ({ path, value: settings.get(path) }))
      .filter(({ value }) => value !== true)
      .map(({ path, value }) => ({
        rule: 'static-mutants-run',
        path,
        problem: `its ignoreStatic is ${value === undefined ? "unset (Stryker's default, false)" : JSON.stringify(value)}: each static mutant reruns every test of the package`,
        fix: 'set "ignoreStatic": true in it, or in the parent configuration it spreads',
        see: SEE_RULE,
      })),
    unread: read.length > 0 ? [] : ['static-mutants-run'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkStrykerStaticMutants = (input: StrykerStaticMutantsInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/stryker-static-mutants',
      characteristicsByRule: STRYKER_STATIC_MUTANTS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-file-read',
        problem: 'the check read no file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
