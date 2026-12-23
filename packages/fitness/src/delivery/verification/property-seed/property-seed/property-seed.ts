/**
 * Property seed (prd.json fitness/delivery/verification/property-seed): No property runs on a literal seed: PBT_SEED alone pins one, for a mutation run, and every other run draws new values.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isConnectorProperty, isFastCheckCall } from '#/helpers/fast-check-calls/fast-check-calls'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import { findOptions, getOptionValue } from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PROPERTY_SEED_RULES = [
  'delivery/verification/property-seed/literal-seed',
  'delivery/verification/property-seed/pending-entry-fixed',
  'delivery/verification/property-seed/no-source-read',
] as const

type PropertySeedRule = (typeof PROPERTY_SEED_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (property-seed.decisions.json, checklist-characteristic).
 */
export const PROPERTY_SEED_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/property-seed/literal-seed': ['delivery.verification'],
  'delivery/verification/property-seed/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/property-seed/no-source-read': ['delivery.verification'],
} as const satisfies Record<PropertySeedRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PROPERTY_SEED_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type PropertySeedInput = JudgedInput<PropertySeedRule>

// Where each failure sends its reader: the note's section and the probe that settled the claim
const SEE_RULE =
  'Property-Based Testing in TypeScript, §7.3 and §6.1; claim-verification property-based-testing/audit/d2-seed-mutant.mjs (L17)'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'literal-seed': 'no source runs a property or configures fast-check',
} as const

type ContentRule = keyof typeof NOTHING_READ

// The place of a call's parameters among its arguments: after the property or the arbitraries, or
// alone; none for a call that runs no property and configures none
const findParametersIndex = (call: ts.CallExpression): number | undefined => {
  if (isFastCheckCall(call, ['configureGlobal'])) return 0

  return isFastCheckCall(call, ['assert']) || isConnectorProperty(call) ? 1 : undefined
}

// The calls of a source that take parameters, each with those it is given
const getRuns = ({ file }: ParsedSource): Array<{ readonly parameters: Array<ts.Expression> }> =>
  collectNodes(file)
    .filter(ts.isCallExpression)
    .flatMap((call) => {
      const index = findParametersIndex(call)

      return index === undefined ? [] : [{ parameters: call.arguments.slice(index, index + 1) }]
    })

// A number as fast-check reports a seed, which may be negative
const isLiteral = (value: ts.Node): boolean =>
  ts.isNumericLiteral(ts.isPrefixUnaryExpression(value) ? value.operand : value)

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const parsed = sources
    .filter(({ text }) => text.includes('fast-check'))
    .map(parseSource)
    .map((source) => ({ ...source, runs: getRuns(source) }))

  return {
    breaches: parsed.flatMap(({ path, file, runs }) =>
      runs
        .flatMap(({ parameters }) => parameters)
        .flatMap((parameters) => findOptions(parameters, 'seed'))
        .filter((seed) => isLiteral(getOptionValue(seed)))
        .map((seed) => ({
          rule: 'literal-seed',
          path,
          problem: `the seed on line ${String(getLine(file, seed))} is a literal: every run draws the same values, so the property explores nothing new`,
          fix: "take the seed out, and keep the values it found in the property's examples",
          see: SEE_RULE,
        })),
    ),
    unread: parsed.some(({ runs }) => runs.length > 0) ? [] : ['literal-seed'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkPropertySeed = (input: PropertySeedInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/property-seed',
      characteristicsByRule: PROPERTY_SEED_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
