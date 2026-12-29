/**
 * The spec validity check (prd.json fitness/requirements/traceability/spec-validity): every prd.json of
 * the project passes the prd skill's validator, which the owner's machine holds and runs in place.
 */
import { z } from 'zod'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { JudgedFile, JudgedInput } from '#/helpers/judge-files/judge-files'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type { ValidatorAnswer } from '#/requirements/traceability/spec-validity/run-prd-validator/run-prd-validator'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const SPEC_VALIDITY_RULES = [
  'requirements/traceability/spec-validity/spec-refused',
  'requirements/traceability/spec-validity/validation-stopped',
  'requirements/traceability/spec-validity/pending-entry-fixed',
] as const

type SpecValidityRule = (typeof SPEC_VALIDITY_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (spec-validity.decisions.json, checklist-characteristic).
 */
export const SPEC_VALIDITY_CHARACTERISTICS_BY_RULE = {
  'requirements/traceability/spec-validity/spec-refused': ['requirements.traceability'],
  'requirements/traceability/spec-validity/validation-stopped': ['requirements.traceability'],
  'requirements/traceability/spec-validity/pending-entry-fixed': ['requirements.traceability'],
} as const satisfies Record<SpecValidityRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const SPEC_VALIDITY_INPUTS = [
  { input: 'the prd.json files', emptyScenarios: ['A project with no prd.json'] },
  { input: 'the prd skill', emptyScenarios: ['A machine without the prd skill'] },
  { input: "the validator's answer", emptyScenarios: ['A validator that answers no JSON'] },
  { input: 'the pending list', emptyScenarios: ['Every prd.json valid'] },
] as const

export type SpecValidityInput = {
  /** Every prd.json of the project, those outside the scope too: an invariant reads its context's. */
  readonly files: ReadonlyArray<JudgedFile>
  readonly pending: JudgedInput<SpecValidityRule>['pending']
  /** A scoped run's folders: only what they hold is reported. */
  readonly scope?: ReadonlyArray<string>
  /** Runs the validator once on every path, each from the project's root. */
  readonly validate: (paths: ReadonlyArray<string>) => ValidatorAnswer
}

const SEE_FAULTS = 'the prd skill, references/entry-point.md, "The faults"'

type Breach = RuleBreach<SpecValidityRule>

const holderSchema = z.looseObject({ id: z.string() })
const nodeSchema = z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())])

// A place of a prd.json, a JSON Pointer the validator gives, from the deepest object with an id that
// holds it: a slice is named by its id, so one added above it moves no pending entry
const nameByIds = (document: unknown, pointer: string): string => {
  const keys = pointer.split('/').slice(1)
  const { id, rest } = keys.reduce<{
    readonly node: unknown
    readonly id: string | undefined
    readonly rest: ReadonlyArray<string>
  }>(
    (held, key) => {
      const node = nodeSchema.safeParse(held.node).data
      const next = Array.isArray(node) ? node[Number(key)] : node?.[key]
      const holder = holderSchema.safeParse(next).data

      return holder === undefined
        ? { node: next, id: held.id, rest: [...held.rest, key] }
        : { node: next, id: holder.id, rest: [] }
    },
    { node: document, id: undefined, rest: [] },
  )

  return [...(id === undefined ? [] : [id]), ...rest].join('/')
}

// A refusal's path as a pending list names it: <file>#<id>/<place in it>:<the validator's rule>
const getRefusalPath = (
  files: ReadonlyArray<JudgedFile>,
  { path, rule }: { readonly path: string; readonly rule: string },
): string => {
  const [file = '', pointer = ''] = path.split('#')
  const text = files.find((candidate) => candidate.path === file)?.text ?? ''

  return `${file}#${nameByIds(parseJson(text), pointer)}:${rule}`
}

// What the validator refused, or why it judged nothing
const getBreaches = (files: ReadonlyArray<JudgedFile>, answer: ValidatorAnswer): Array<Breach> => {
  if (answer._tag === 'NoJson')
    return [
      {
        rule: 'requirements/traceability/spec-validity/validation-stopped',
        path: '.',
        problem: `the prd skill's validator answered no JSON: ${answer.error}`,
        see: SEE_FAULTS,
      },
    ]

  if (answer._tag !== 'Refused') return []

  if (answer.failures.length > 0)
    return answer.failures.map((refusal) => ({
      ...refusal,
      rule: 'requirements/traceability/spec-validity/spec-refused',
      path: getRefusalPath(files, refusal),
    }))

  return (answer.paths.length > 0 ? answer.paths : ['.']).map((path) => ({
    rule: 'requirements/traceability/spec-validity/validation-stopped',
    path,
    problem: answer.problem,
    ...(answer.fix !== undefined && { fix: answer.fix }),
    see: SEE_FAULTS,
  }))
}

// Only a specification the validator judged says that a listed failure is fixed
const isJudged = (answer: ValidatorAnswer): boolean =>
  answer._tag === 'Valid' || (answer._tag === 'Refused' && answer.code === 'spec-invalid')

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkSpecValidity = (input: SpecValidityInput): CheckResult => {
  const answer = input.validate(input.files.map(({ path }) => path))

  if (answer._tag === 'NoSkill')
    return {
      failures: [],
      notices: [
        {
          rule: 'requirements/traceability/spec-validity/spec-refused',
          path: '.',
          message: `the rule read nothing: this machine has no prd skill, so ${String(input.files.length)} prd.json files are not validated`,
        },
      ],
    }
  const found = getBreaches(input.files, answer)
  // The project's own failure is no file's: a scoped run has it too
  const breaches = found.filter(
    ({ path }) => path === '.' || isInScope(input.scope, path.split('#')[0] ?? path),
  )

  return applyPendingList(
    breaches.map((breach) => createRuleFailure(SPEC_VALIDITY_CHARACTERISTICS_BY_RULE, breach)),
    input.pending,
    (path) =>
      createRuleFailure(SPEC_VALIDITY_CHARACTERISTICS_BY_RULE, {
        rule: 'requirements/traceability/spec-validity/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: 'rules/new-convention-ships-with-its-check.md',
      }),
    isJudged(answer)
      ? []
      : found.map((by) => ({
          rule: 'requirements/traceability/spec-validity/spec-refused',
          path: '.',
          by,
        })),
  )
}
