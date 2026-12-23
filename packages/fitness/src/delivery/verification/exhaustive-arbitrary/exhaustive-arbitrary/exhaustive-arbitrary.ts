/**
 * Exhaustive arbitrary (prd.json fitness/delivery/verification/exhaustive-arbitrary): A slice with several commands or events keys their arbitraries by variant, so the type check refuses a variant no property draws, and the commit gate runs that type check.
 */
import { posix } from 'node:path'

import * as ts from 'typescript'
import { z } from 'zod'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { GATES, listNames } from '#/helpers/gate-scripts/gate-scripts'
import { getOwnSources } from '#/helpers/get-own-sources/get-own-sources'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { declaresFastCheck } from '#/helpers/package-facts/package-facts'
import { parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const EXHAUSTIVE_ARBITRARY_RULES = [
  'delivery/verification/exhaustive-arbitrary/variant-not-forced',
  'delivery/verification/exhaustive-arbitrary/type-check-not-in-gate',
  'delivery/verification/exhaustive-arbitrary/pending-entry-fixed',
  'delivery/verification/exhaustive-arbitrary/no-source-read',
] as const

type ExhaustiveArbitraryRule = (typeof EXHAUSTIVE_ARBITRARY_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (exhaustive-arbitrary.decisions.json, checklist-characteristic).
 */
export const EXHAUSTIVE_ARBITRARY_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/exhaustive-arbitrary/variant-not-forced': ['delivery.verification'],
  'delivery/verification/exhaustive-arbitrary/type-check-not-in-gate': ['delivery.verification'],
  'delivery/verification/exhaustive-arbitrary/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/exhaustive-arbitrary/no-source-read': ['delivery.verification'],
} as const satisfies Record<ExhaustiveArbitraryRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const EXHAUSTIVE_ARBITRARY_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface ExhaustiveArbitraryInput extends JudgedInput<ExhaustiveArbitraryRule> {
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the note's section and the probe that settled the claim
const SEE_RULE =
  'Property-Based Testing in TypeScript, §4.8; claim-verification property-based-testing/audit/h-exhaustive-arbitrary.ts (L41, L42)'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'variant-not-forced': 'no slice handles several commands or several events',
  'type-check-not-in-gate': 'the root declares no verify:pre-commit script',
} as const

type ContentRule = keyof typeof NOTHING_READ

// What a slice's file folds or decides over, by the parameter that takes it
const PARAMETER_BY_SUFFIX = { '.decide.ts': 'command', '.evolve.ts': 'event' } as const

const ARBITRARY = /\.arbitrary\.ts$|\.property\.test\.ts$/

// The names a file's parameters of a name are typed by: BorrowerCommand in (command: BorrowerCommand)
const getParameterTypes = (file: ts.SourceFile, parameter: string): Set<string> =>
  new Set(
    collectNodes(file)
      .filter(ts.isParameter)
      .filter(({ name }) => ts.isIdentifier(name) && name.text === parameter)
      .flatMap(({ type }) =>
        type !== undefined && ts.isTypeReferenceNode(type) ? [type.typeName.getText(file)] : [],
      ),
  )

// A union a slice's file takes, of two variants or more, and where it is declared
type Union = { readonly path: string; readonly name: string; readonly count: number }

const getUnions = ({ path, file }: ParsedSource): Array<Union> =>
  Object.entries(PARAMETER_BY_SUFFIX)
    .filter(([suffix]) => path.endsWith(suffix))
    .flatMap(([, parameter]) => {
      const types = getParameterTypes(file, parameter)

      return file.statements
        .filter(ts.isTypeAliasDeclaration)
        .filter(({ name }) => types.has(name.text))
        .flatMap(({ name, type }) =>
          ts.isUnionTypeNode(type) ? [{ path, name: name.text, count: type.types.length }] : [],
        )
    })

// The union a type keys a record by: BorrowerCommand in Record<BorrowerCommand['_tag'], …>
const findKeyedUnion = (type: ts.TypeNode | undefined): string | undefined => {
  if (type === undefined || !ts.isTypeReferenceNode(type)) return undefined
  const [key] = type.typeArguments ?? []

  return type.typeName.getText() === 'Record' &&
    key !== undefined &&
    ts.isIndexedAccessTypeNode(key) &&
    ["'_tag'", "'type'"].includes(key.indexType.getText().replaceAll('"', "'"))
    ? key.objectType.getText()
    : undefined
}

// The unions a file's arbitraries are keyed by, through satisfies or through an annotation
const getRecords = ({ path, file }: ParsedSource) => {
  const nodes = collectNodes(file)

  return {
    path,
    satisfied: nodes.filter(ts.isSatisfiesExpression).map(({ type }) => findKeyedUnion(type)),
    annotated: nodes.filter(ts.isVariableDeclaration).map(({ type }) => findKeyedUnion(type)),
  }
}

type Breaches = Judgement<ContentRule>['breaches']

// The breach of a union no arbitrary beside it satisfies a record of
const judgeUnion = (
  { path, name, count }: Union,
  records: ReadonlyArray<ReturnType<typeof getRecords>>,
): Breaches => {
  const beside = records.filter((record) => posix.dirname(record.path) === posix.dirname(path))

  if (beside.some(({ satisfied }) => satisfied.includes(name))) return []
  const annotated = beside.find((record) => record.annotated.includes(name))

  if (annotated !== undefined)
    return [
      {
        rule: 'variant-not-forced',
        path: annotated.path,
        problem: `the arbitraries of ${name} are declared : Record, which widens each entry to the whole union`,
        fix: `write satisfies Record<${name}['_tag'], fc.Arbitrary<${name}>> after the object instead`,
        see: SEE_RULE,
      },
    ]

  return [
    {
      rule: 'variant-not-forced',
      path,
      problem: `${name} has ${String(count)} variants, and no arbitrary beside it is keyed by them: a variant nobody draws is missing from every property, and each stays green`,
      fix: `build its arbitrary from an object with one entry per variant that satisfies Record<${name}['_tag'], fc.Arbitrary<${name}>>, or ['type'] for Emmett's events`,
      see: SEE_RULE,
    },
  ]
}

const manifestSchema = z.object({ scripts: z.record(z.string(), z.string()).default({}) })

const getScripts = ({ manifest }: PackageManifest): Readonly<Record<string, string>> =>
  manifestSchema.parse(manifest).scripts

// Whether scripts of a name run tsc, themselves or through those they name: turbo runs a name in
// every package that declares it
const runsTypeCheck = (
  scripts: ReadonlyArray<Readonly<Record<string, string>>>,
  name: string,
  seen: ReadonlyArray<string> = [],
): boolean =>
  !seen.includes(name) &&
  scripts
    .flatMap((declared) => declared[name] ?? [])
    .some(
      (command) =>
        /(?:^|[\s/])tsc(?:\s|$)/.test(command) ||
        listNames(command, scripts.flatMap(Object.keys)).some((named) =>
          runsTypeCheck(scripts, named, [...seen, name]),
        ),
    )

// The breach of a commit gate that checks no type; none when the root declares no gate
const judgeGate = (packages: ReadonlyArray<PackageManifest>): Breaches | undefined => {
  const scripts = packages.map(getScripts)
  const root = packages.find(({ path }) => path === '.')
  const gates = root === undefined ? [] : GATES.filter((gate) => gate in getScripts(root))

  if (gates.length === 0) return undefined

  return gates.some((gate) => runsTypeCheck(scripts, gate))
    ? []
    : [
        {
          rule: 'type-check-not-in-gate',
          path: 'package.json',
          problem:
            'verify:pre-commit runs no tsc: Vitest runs code the type check refuses, so a variant missing from an arbitrary reaches the main branch',
          fix: 'run ts:check in verify:pre-commit',
          see: SEE_RULE,
        },
      ]
}

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { packages }: ExhaustiveArbitraryInput,
): Judgement<ContentRule> => {
  // A package that draws no property has no arbitrary to key
  const drawn = packages
    .filter(declaresFastCheck)
    .flatMap(({ path }) => getOwnSources(path, packages, sources))
  const unions = drawn
    .filter(({ path }) => /\.(?:decide|evolve)\.ts$/.test(path))
    .map(parseSource)
    .flatMap(getUnions)
  // The arbitraries are parsed only for a slice that has a union to key
  const records =
    unions.length === 0
      ? []
      : drawn
          .filter(({ path }) => ARBITRARY.test(path))
          .map(parseSource)
          .map(getRecords)
  const gate = judgeGate(packages)

  return {
    breaches: [...unions.flatMap((union) => judgeUnion(union, records)), ...(gate ?? [])],
    unread: [
      ...(unions.length > 0 ? [] : (['variant-not-forced'] as const)),
      ...(gate === undefined ? (['type-check-not-in-gate'] as const) : []),
    ],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkExhaustiveArbitrary = (input: ExhaustiveArbitraryInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/exhaustive-arbitrary',
      characteristicsByRule: EXHAUSTIVE_ARBITRARY_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
