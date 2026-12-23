// The test-name fitness function (prd.json fitness/requirements/traceability/test-names): every scenario and every
// guarantee of a done slice, and every invariant a done slice holds, has a test that runs under its
// own block. The tests are the project's own Vitest's to name (read-vitest-tests.ts): this check
// knows no project's name.
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { z } from 'zod'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type {
  TestReading,
  VitestTest,
  VitestTests,
} from '#/helpers/read-vitest-tests/read-vitest-tests'
import type { AtRisk, CheckResult, Notice, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const TEST_NAMES_INPUTS = [
  { input: 'the tests Vitest names', emptyScenarios: ['Vitest finds no test'] },
  { input: "the project's prd.json files", emptyScenarios: ['The scan reads no done slice'] },
  {
    input: 'the pending list',
    emptyScenarios: ['A scenario with a test under its own block passes'],
  },
] as const

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const TEST_NAMES_RULES = [
  'requirements/traceability/test-names/no-test-read',
  'requirements/traceability/test-names/configuration-not-loaded',
  'requirements/traceability/test-names/vitest-not-installed',
  'requirements/traceability/test-names/test-file-not-read',
  'requirements/traceability/test-names/invalid-prd',
  'requirements/traceability/test-names/no-done-slice-read',
  'requirements/traceability/test-names/pending-entry-fixed',
  'requirements/traceability/test-names/scenario-without-test',
  'requirements/traceability/test-names/guarantee-without-test',
  'requirements/traceability/test-names/invariant-without-test',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (test-names.decisions.json, checklist-characteristic).
 */
export const TEST_NAMES_CHARACTERISTICS_BY_RULE = {
  'requirements/traceability/test-names/no-test-read': ['requirements.traceability'],
  'requirements/traceability/test-names/configuration-not-loaded': ['requirements.traceability'],
  'requirements/traceability/test-names/vitest-not-installed': ['requirements.traceability'],
  'requirements/traceability/test-names/test-file-not-read': ['requirements.traceability'],
  'requirements/traceability/test-names/invalid-prd': ['requirements.traceability'],
  'requirements/traceability/test-names/no-done-slice-read': ['requirements.traceability'],
  'requirements/traceability/test-names/pending-entry-fixed': ['requirements.traceability'],
  'requirements/traceability/test-names/scenario-without-test': ['requirements.traceability'],
  'requirements/traceability/test-names/guarantee-without-test': ['requirements.traceability'],
  'requirements/traceability/test-names/invariant-without-test': ['requirements.traceability'],
} as const satisfies Record<TestNamesRule, AtRisk>

type TestNamesRule = (typeof TEST_NAMES_RULES)[number]

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_NAMES = 'rules/naming-conventions.md, "Test names"'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_PRD = 'the prd skill, references/prd-format.md'

const SEE_VITEST = 'Vitest, the guide on its configuration'

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<TestNamesRule>

const createBreach = (
  rule: TestNamesRule,
  path: string,
  problem: string,
  see: string,
  fix?: string,
): Breach => ({ rule, path, problem, ...(fix !== undefined && { fix }), see })

// The failure of a block no test that runs is named after, in the prd.json that names it: a scenario
// or a guarantee of a slice, an invariant
const createBlockBreach = (
  rule: TestNamesRule,
  path: string,
  owner: string,
  block: string,
): Breach =>
  createBreach(
    rule,
    path,
    `no test that runs is named after ${owner} > ${block}`,
    SEE_NAMES,
    `write a test under describe('${owner}') > describe('${block}') that no skip, todo or condition stops`,
  )

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: TestNamesRule; readonly path: string }

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

// Code-unit order of two texts, no locale collation, so the report reads the same on every machine
const compareTexts = (left: string, right: string): number => {
  if (left === right) return 0

  return left < right ? -1 : 1
}

// Two failures by their rule, then their path, then their problem
const compareBreaches = (left: Breach, right: Breach): number =>
  compareTexts(left.rule, right.rule) ||
  compareTexts(left.path, right.path) ||
  compareTexts(left.problem, right.problem)

const SliceSchema = z.object({
  id: z.string(),
  status: z.string(),
  acceptanceCriteria: z.array(z.object({ scenario: z.string() })),
  guarantees: z.record(z.string(), z.array(z.string())).optional(),
})

// A chapter holds its slices and sub-chapters, each a chapter: the getter is the form Zod requires
// of a recursive schema
const ChapterSchema = z.object({
  slices: z.array(SliceSchema),
  get subChapters() {
    return z.array(ChapterSchema).optional()
  },
})

type Chapter = z.infer<typeof ChapterSchema>

// An invariant and the records of the slices of its context: slice id → "held" | "n/a — <reason>"
const InvariantSchema = z.object({
  id: z.string(),
  statement: z.string(),
  slices: z.record(z.string(), z.string()),
})

// A context folder's prd.json may hold invariants and no chapter (the prd skill's prd-format.md,
// "Invariants"); one holding neither is of another shape
const PrdSchema = z
  .object({
    chapters: z.array(ChapterSchema).optional(),
    invariants: z.array(InvariantSchema).optional(),
  })
  .refine((prd) => prd.chapters !== undefined || prd.invariants !== undefined)

// The slices of a chapter and, one after the other, of its sub-chapters
const getChapterSlices = (chapter: Chapter): Array<z.infer<typeof SliceSchema>> => [
  ...chapter.slices,
  ...(chapter.subChapters ?? []).flatMap(getChapterSlices),
]

// What of the project's tests was not read: nothing of it may pass in silence
const listReadBreaches = ({ tests, unloaded, uninstalled, unread }: VitestTests): Array<Breach> => [
  ...(tests.length === 0
    ? [
        createBreach(
          'requirements/traceability/test-names/no-test-read',
          '.',
          'Vitest finds no test: an empty read is a broken read',
          SEE_EMPTY,
        ),
      ]
    : []),
  ...unloaded.map((path) =>
    createBreach(
      'requirements/traceability/test-names/configuration-not-loaded',
      path,
      'Vitest cannot load this configuration, so its tests are not read',
      SEE_VITEST,
      'run vitest list with it to read the error, then fix it',
    ),
  ),
  ...uninstalled.map((path) =>
    createBreach(
      'requirements/traceability/test-names/vitest-not-installed',
      path,
      'its folder loads no Vitest, so its tests are not read',
      SEE_VITEST,
      "install the project's dependencies",
    ),
  ),
  ...unread.map((path) =>
    createBreach(
      'requirements/traceability/test-names/test-file-not-read',
      path,
      'Vitest cannot read the tests of this file, so a block below may be in it',
      SEE_VITEST,
      'run it to read the error, then fix it',
    ),
  ),
]

/**
 * Reads the project's done slices and the tests its own Vitest names for a scenario or a guarantee
 * no test that runs is named after.
 *
 * @param root - The project's root.
 * @param askVitest - Asks the project's own Vitest for its tests: parsed, when a done slice holds a
 *   block to look for, then loaded, only when a block is in none of the parsed ones.
 * @param pending - The failures the project's pending list names, as the runner's reader gives
 *   them.
 * @param scope - The folders a scoped run reads the prd.json files of; the whole project without it.
 * @returns One failure per breach, each its characteristic, rule, path, problem, fix when one is
 *   known, and where to look, sorted by rule, then path, then problem; none when the check passes.
 *   And one notice per rule that read nothing, none beside an empty read the failures report.
 */
export function checkTestNames(
  root: string,
  askVitest: (reading: TestReading) => VitestTests,
  pending: ReadonlyArray<PendingEntry>,
  scope?: ReadonlyArray<string>,
): CheckResult {
  // A scoped run reads the prd.json files under its folders alone
  const prdReads = listFilesOnDisk(root)
    .filter((path) => basename(path) === 'prd.json' && isInScope(scope, path))
    .map((path) => {
      const result = PrdSchema.safeParse(parseJson(readFileSync(join(root, path), 'utf8')))

      if (!result.success)
        return {
          path,
          chapters: [],
          invariants: [],
          invalid: [
            createBreach(
              'requirements/traceability/test-names/invalid-prd',
              path,
              "it holds neither chapters nor invariants of the prd skill's shape",
              SEE_PRD,
              "run the prd skill's validator on it",
            ),
          ],
        }

      return {
        path,
        chapters: result.data.chapters ?? [],
        invariants: result.data.invariants ?? [],
        invalid: [],
      }
    })
  const invalidPrds = prdReads.flatMap((read) => read.invalid)

  // Each done slice with the prd.json that holds it
  const doneSlices = prdReads.flatMap((read) =>
    read.chapters
      .flatMap(getChapterSlices)
      .filter((slice) => slice.status === 'done')
      .map((slice) => ({ slice, path: read.path })),
  )
  const empty =
    doneSlices.length === 0
      ? [
          createBreach(
            'requirements/traceability/test-names/no-done-slice-read',
            '.',
            'the scan read no done slice: an empty read is a broken read',
            SEE_EMPTY,
          ),
        ]
      : []
  // An invariant a done slice holds needs a test that runs under its own block, whatever prd.json
  // declares it (test-names.decisions.json invariants-held-by-done-slices)
  const invariantsHeld = prdReads.flatMap((read) =>
    read.invariants
      .filter((invariant) =>
        Object.entries(invariant.slices).some(
          ([sliceId, record]) =>
            record === 'held' && doneSlices.some(({ slice }) => slice.id === sliceId),
        ),
      )
      .map((invariant) => ({ invariant, path: read.path })),
  )
  // The failures of the blocks no test that runs is named after, among the tests given: a test whose last
  // two ancestor titles are the slice id and the block

  const listBlockBreaches = (tests: ReadonlyArray<VitestTest>): Array<Breach> => {
    const hasTest = (sliceId: string, block: string) =>
      tests.some(
        ({ ancestors, runs }) => runs && ancestors.at(-2) === sliceId && ancestors.at(-1) === block,
      )
    const failures = doneSlices.flatMap(({ slice, path }) => [
      ...slice.acceptanceCriteria
        .filter((criterion) => !hasTest(slice.id, `Scenario: ${criterion.scenario}`))
        .map((criterion) =>
          createBlockBreach(
            'requirements/traceability/test-names/scenario-without-test',
            path,
            slice.id,
            `Scenario: ${criterion.scenario}`,
          ),
        ),
      ...Object.values(slice.guarantees ?? {})
        .flat()
        .filter((guarantee) => !hasTest(slice.id, `Guarantee: ${guarantee}`))
        .map((guarantee) =>
          createBlockBreach(
            'requirements/traceability/test-names/guarantee-without-test',
            path,
            slice.id,
            `Guarantee: ${guarantee}`,
          ),
        ),
    ])
    const invariantFailures = invariantsHeld
      .filter(({ invariant }) => !hasTest(invariant.id, `Invariant: ${invariant.statement}`))
      .map(({ invariant, path }) =>
        createBlockBreach(
          'requirements/traceability/test-names/invariant-without-test',
          path,
          invariant.id,
          `Invariant: ${invariant.statement}`,
        ),
      )

    return [...failures, ...invariantFailures]
  }

  // What Vitest was asked, and the blocks it names no test for. The test files are loaded only when their
  // text, read in less time, leaves a block with no test
  const readBlocks = (): Array<Breach> => {
    const parsed = askVitest('parsed')

    if (listBlockBreaches(parsed.tests).length === 0) return listReadBreaches(parsed)

    const loaded = askVitest('loaded')
    const tests = [...parsed.tests, ...loaded.tests]
    const missing = listBlockBreaches(tests)

    // A file whose tests are not read matters only to a block still looked for
    return [
      ...listReadBreaches({ ...loaded, tests, unread: missing.length === 0 ? [] : loaded.unread }),
      ...missing,
    ]
  }
  const breaches = [...(doneSlices.length === 0 ? [] : readBlocks()), ...invalidPrds, ...empty]
  // A listed failure is skipped; an entry that matches no failure no longer needs the list
  const unlisted = breaches.filter((breach) => !pending.some((entry) => isListed(breach, entry)))
  const fixed = pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }) =>
      createBreach(
        'requirements/traceability/test-names/pending-entry-fixed',
        path,
        'it is listed as pending and no longer fails',
        SEE_PENDING,
        'remove it from the pending list',
      ),
    )

  // A rule that read nothing leaves a notice, never a failure; with no done slice read, the
  // failure no-done-slice-read already says it, and the rules reading a done slice's guarantees and
  // the invariants done slices hold leave none. Every done slice holds a scenario (the prd skill's
  // format: one acceptance criterion at least), so the scenarios' rule reads one whenever it runs
  const notices: Array<Notice> =
    doneSlices.length === 0
      ? []
      : [
          ...(doneSlices.some(
            ({ slice }) => Object.values(slice.guarantees ?? {}).flat().length > 0,
          )
            ? []
            : [
                {
                  rule: 'requirements/traceability/test-names/guarantee-without-test',
                  path: '.',
                  message: 'the rule read nothing: no done slice holds a guarantee',
                },
              ]),
          ...(invariantsHeld.length > 0
            ? []
            : [
                {
                  rule: 'requirements/traceability/test-names/invariant-without-test',
                  path: '.',
                  message: 'the rule read nothing: no done slice holds an invariant',
                },
              ]),
        ]

  return {
    failures: [...unlisted, ...fixed]
      .toSorted(compareBreaches)
      .map((breach) => createRuleFailure(TEST_NAMES_CHARACTERISTICS_BY_RULE, breach)),
    notices,
  }
}
