/**
 * UUID version (prd.json fitness/delivery/verification/uuid-version; candidates row PBT-4): every
 * fc.uuid() draws version 4 ids, fc.uuid({ version: 4 }), the version the domain makes, since a
 * bare fc.uuid() draws versions 1 to 8 (claim-verification property-based-testing, ledger L4).
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { FAST_CHECK_MODULES, getFastCheckNames } from '#/helpers/fast-check-names/fast-check-names'
import { findImport } from '#/helpers/find-import/find-import'
import { findOptions, getOptionValue } from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const UUID_VERSION_RULES = [
  'delivery/verification/uuid-version/uuid-not-version-4',
  'delivery/verification/uuid-version/pending-entry-fixed',
  'delivery/verification/uuid-version/no-source-read',
] as const

type UuidVersionRule = (typeof UUID_VERSION_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (uuid-version.decisions.json, checklist-characteristic).
 */
export const UUID_VERSION_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/uuid-version/uuid-not-version-4': ['delivery.verification'],
  'delivery/verification/uuid-version/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/uuid-version/no-source-read': ['delivery.verification'],
} as const satisfies Record<UuidVersionRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const UUID_VERSION_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Version 4 ids'] },
] as const

/** A source file of the project, its path from the project's root. */
export type UuidVersionSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: UuidVersionRule; readonly path: string }

export type UuidVersionInput = {
  readonly sources: ReadonlyArray<UuidVersionSource>
  readonly pending: ReadonlyArray<PendingEntry>
}

// Where each failure sends its reader: the note's section and the probe that settled the claim
const SEE_RULE =
  'Property-Based Testing in TypeScript, §4.1; claim-verification property-based-testing/probes/01-defaults.mjs'

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<UuidVersionRule>

// The calls of fast-check's uuid: fc.uuid(…), or uuid(…) imported by name; never another library's,
// as Drizzle's uuid('id') or Zod's z.uuid()
const findUuidCalls = (file: ts.SourceFile): Array<ts.CallExpression> => {
  const fastCheck = getFastCheckNames(file)

  const isFastCheckUuid = (callee: ts.Expression): boolean => {
    if (ts.isPropertyAccessExpression(callee))
      return (
        callee.name.text === 'uuid' &&
        ts.isIdentifier(callee.expression) &&
        fastCheck.includes(callee.expression.text)
      )
    const imported = ts.isIdentifier(callee) ? findImport(file, callee.text) : undefined

    return imported?.name === 'uuid' && FAST_CHECK_MODULES.includes(imported.module)
  }

  return collectNodes(file)
    .filter(ts.isCallExpression)
    .filter(({ expression }) => isFastCheckUuid(expression))
}

// The version a call asks for by its number, in its first argument or a constant of the file that holds
// it; none when it names none
const findVersion = ({ arguments: [options] }: ts.CallExpression): string | undefined =>
  options === undefined
    ? undefined
    : findOptions(options, 'version')
        .map((option) => getOptionValue(option))
        .find(ts.isNumericLiteral)?.text

const isTest = (path: string): boolean => /\.test\.tsx?$/.test(path)

// Version 4, or another one a test names, to prove it is refused
const isAllowed = (path: string, call: ts.CallExpression): boolean => {
  const version = findVersion(call)

  return version === '4' || (version !== undefined && isTest(path))
}

// A source file parsed once, with its fc.uuid calls in source order
type ParsedSource = {
  readonly path: string
  readonly file: ts.SourceFile
  readonly calls: ReadonlyArray<ts.CallExpression>
}

const parseSource = ({ path, text }: UuidVersionSource): ParsedSource => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

  return { path, file, calls: findUuidCalls(file) }
}

// One breach per fc.uuid call that draws an id of another version than 4
const getBreaches = ({ path, file, calls }: ParsedSource): Array<Breach> =>
  calls
    .filter((call) => !isAllowed(path, call))
    .map((call) => ({
      rule: 'delivery/verification/uuid-version/uuid-not-version-4',
      path,
      problem: `fc.uuid on line ${String(file.getLineAndCharacterOfPosition(call.getStart(file)).line + 1)} draws versions 1 to 8, or another than 4: the domain makes version 4 ids`,
      fix: 'call fc.uuid({ version: 4 })',
      see: SEE_RULE,
    }))

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkUuidVersion = (input: UuidVersionInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(UUID_VERSION_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/uuid-version/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const sources = input.sources.map(parseSource)
  const breaches = sources.flatMap(getBreaches)
  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  const fixed = input.pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'delivery/verification/uuid-version/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(UUID_VERSION_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: sources.some(({ calls }) => calls.length > 0)
      ? []
      : [
          {
            rule: 'delivery/verification/uuid-version/uuid-not-version-4',
            path: '.',
            message: 'the rule read nothing: no source calls fc.uuid',
          },
        ],
  }
}
