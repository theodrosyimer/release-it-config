/**
 * URL refinement (prd.json fitness/reliability/fault-tolerance/url-refinement): A refinement of a URL schema that builds a new URL checks URL.canParse first, since Zod runs it on a text z.url() has refused, and the throw leaves safeParse.
 */

import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import { resolveConstant } from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const URL_REFINEMENT_RULES = [
  'reliability/fault-tolerance/url-refinement/url-built-unchecked',
  'reliability/fault-tolerance/url-refinement/pending-entry-fixed',
  'reliability/fault-tolerance/url-refinement/no-source-file-read',
] as const

type UrlRefinementRule = (typeof URL_REFINEMENT_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (url-refinement.decisions.json, checklist-characteristic).
 */
export const URL_REFINEMENT_CHARACTERISTICS_BY_RULE = {
  'reliability/fault-tolerance/url-refinement/url-built-unchecked': [
    'reliability.fault-tolerance',
    'compatibility.interoperability',
  ],
  'reliability/fault-tolerance/url-refinement/pending-entry-fixed': ['reliability.fault-tolerance'],
  'reliability/fault-tolerance/url-refinement/no-source-file-read': ['reliability.fault-tolerance'],
} as const satisfies Record<UrlRefinementRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const URL_REFINEMENT_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type UrlRefinementInput = JudgedInput<UrlRefinementRule>

// Where each failure sends its reader: the verified claim the rule rests on
const SEE_RULE =
  'packages/fitness/src/reliability/fault-tolerance/url-refinement/url-refinement/url-refinement.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'url-built-unchecked': 'no source refines a URL schema' } as const

type ContentRule = keyof typeof NOTHING_READ

const REFINEMENTS: ReadonlySet<string> = new Set(['refine', 'superRefine'])

// Whether a chain of calls holds url(): z.url(), z.string().url().min(1), or a constant that does
const buildsUrlSchema = (node: ts.Node): boolean => {
  const value = resolveConstant(node)

  return (
    ts.isCallExpression(value) &&
    ts.isPropertyAccessExpression(value.expression) &&
    (value.expression.name.text === 'url' || buildsUrlSchema(value.expression.expression))
  )
}

// The functions a file gives to the refinements of a URL schema
const findRefinements = (file: ts.SourceFile): Array<ts.Node> =>
  collectNodes(file).flatMap((node) =>
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    REFINEMENTS.has(node.expression.name.text) &&
    buildsUrlSchema(node.expression.expression) &&
    node.arguments[0] !== undefined
      ? [resolveConstant(node.arguments[0])]
      : [],
  )

// The new URL(…) of a refinement that never asks URL.canParse
const findUnchecked = (refinement: ts.Node): Array<ts.Node> => {
  const nodes = collectNodes(refinement)

  if (
    nodes.some((node) => ts.isCallExpression(node) && node.expression.getText() === 'URL.canParse')
  )
    return []

  return nodes.filter((node) => ts.isNewExpression(node) && node.expression.getText() === 'URL')
}

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const refined = sources
    .map(parseSource)
    .map(({ path, file }) => ({ path, file, refinements: findRefinements(file) }))

  return {
    breaches: refined.flatMap(({ path, file, refinements }) =>
      [...new Set(refinements.flatMap(findUnchecked))].map((node) => ({
        rule: 'url-built-unchecked',
        path,
        problem: `the refinement builds a new URL on line ${String(getLine(file, node))} without URL.canParse: Zod runs it on a text z.url() refused, and safeParse throws instead of naming the field`,
        fix: 'check URL.canParse first in the refinement',
        see: SEE_RULE,
      })),
    ),
    unread: refined.some(({ refinements }) => refinements.length > 0)
      ? []
      : ['url-built-unchecked'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkUrlRefinement = (input: UrlRefinementInput): CheckResult =>
  judgeFiles(
    {
      name: 'reliability/fault-tolerance/url-refinement',
      characteristicsByRule: URL_REFINEMENT_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
