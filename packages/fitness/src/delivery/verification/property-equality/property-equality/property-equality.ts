/**
 * Property equality (prd.json fitness/delivery/verification/property-equality): Every property compares with toStrictEqual, never toEqual, which takes { key: undefined } for {} and so lets a key appear or go unseen.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isConnectorProperty, isFastCheckCall } from '#/helpers/fast-check-calls/fast-check-calls'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PROPERTY_EQUALITY_RULES = [
  'delivery/verification/property-equality/loose-equality',
  'delivery/verification/property-equality/pending-entry-fixed',
  'delivery/verification/property-equality/no-source-read',
] as const

type PropertyEqualityRule = (typeof PROPERTY_EQUALITY_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (property-equality.decisions.json, checklist-characteristic).
 */
export const PROPERTY_EQUALITY_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/property-equality/loose-equality': ['delivery.verification'],
  'delivery/verification/property-equality/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/property-equality/no-source-read': ['delivery.verification'],
} as const satisfies Record<PropertyEqualityRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PROPERTY_EQUALITY_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type PropertyEqualityInput = JudgedInput<PropertyEqualityRule>

// Where each failure sends its reader: the note's section and the probe that settled the claim
const SEE_RULE =
  'Property-Based Testing in TypeScript, §7.1; claim-verification property-based-testing/audit/a-toequal.test.ts (L12, L13)'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'loose-equality': 'no source holds a property' } as const

type ContentRule = keyof typeof NOTHING_READ

const PROPERTY_TEST = /\.property\.test\.tsx?$/

// A property: fc.property(…), or what the connector's it.prop([…]) is called with
const isProperty = (call: ts.CallExpression): boolean =>
  isFastCheckCall(call, ['property', 'asyncProperty']) ||
  (ts.isCallExpression(call.expression) && isConnectorProperty(call.expression))

// What a source holds that is a property's: the whole of a property test, else each property
const getProperties = ({ path, file }: ParsedSource): Array<ts.Node> =>
  PROPERTY_TEST.test(path)
    ? [file]
    : collectNodes(file).filter(ts.isCallExpression).filter(isProperty)

// The matcher a call is: toEqual in expect(…).toEqual(…) and expect(…).not.toEqual(…)
const findLooseMatcher = (node: ts.Node): Array<ts.Node> =>
  ts.isCallExpression(node) &&
  ts.isPropertyAccessExpression(node.expression) &&
  node.expression.name.text === 'toEqual'
    ? [node.expression.name]
    : []

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const parsed = sources
    // A text with no property is not parsed
    .filter(({ path, text }) => PROPERTY_TEST.test(path) || text.includes('fast-check'))
    .map(parseSource)
    .map((source) => ({ ...source, properties: getProperties(source) }))

  return {
    breaches: parsed.flatMap(({ path, file, properties }) =>
      // A property inside another holds the same matcher once
      [...new Set(properties.flatMap(collectNodes).flatMap(findLooseMatcher))].map((matcher) => ({
        rule: 'loose-equality',
        path,
        problem: `toEqual on line ${String(getLine(file, matcher))} compares in a property: it takes { key: undefined } for {}, so a key that appears or goes passes unseen`,
        fix: 'compare with toStrictEqual',
        see: SEE_RULE,
      })),
    ),
    unread: parsed.some(({ properties }) => properties.length > 0) ? [] : ['loose-equality'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkPropertyEquality = (input: PropertyEqualityInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/property-equality',
      characteristicsByRule: PROPERTY_EQUALITY_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
