// The test-name fitness function (prd.json fitness/requirements/traceability/test-names): every scenario and every
// guarantee of a done slice, and every invariant a done slice holds, has a test that runs under its
// own block. The tests are the project's own Vitest's to name (read-vitest-tests.ts): this check
// knows no project's name.
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import type { StoppedRule } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import { PrdSchema, getChapterSlices } from '#/helpers/prd-file/prd-file'
import type {
  TestReading,
  VitestTest,
  VitestTests,
} from '#/helpers/read-vitest-tests/read-vitest-tests'
import type { AtRisk, CheckResult, Failure, Notice, RuleBreach } from '#/runner/check/check'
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
  'requirements/traceability/test-names/vitest-stopped',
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
  'requirements/traceability/test-names/vitest-stopped': ['requirements.traceability'],
  'requirements/traceability/test-names/invalid-prd': ['requirements.traceability'],
  'requirements/traceability/test-names/no-done-slice-read': ['requirements.traceability'],
  'requirements/traceability/test-names/pending-entry-fixed': ['requirements.traceability'],
  'requirements/traceability/test-names/scenario-without-test': ['requirements.traceability'],
  'requirements/traceability/test-names/guarantee-without-test': ['requirements.traceability'],
  'requirements/traceability/test-names/invariant-without-test': ['requirements.traceability'],
} as const satisfies Record<TestNamesRule, AtRisk>

type TestNamesRule = (typeof TEST_NAMES_RULES)[number]

// The rules that look for the test of a prd.json's block
const BLOCK_RULES = [
  'requirements/traceability/test-names/scenario-without-test',
  'requirements/traceability/test-names/guarantee-without-test',
  'requirements/traceability/test-names/invariant-without-test',
] as const satisfies ReadonlyArray<TestNamesRule>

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

// Code-unit order of two texts, no locale collation, so the report reads the same on every machine
const compareTexts = (left: string, right: string): number => {
  if (left === right) return 0

  return left < right ? -1 : 1
}

// Two failures by their rule, then their path, then their problem
const compareBreaches = (left: Failure, right: Failure): number =>
  compareTexts(left.rule, right.rule) ||
  compareTexts(left.path, right.path) ||
  compareTexts(left.problem, right.problem)

// What of the project's tests was not read: nothing of it may pass in silence
const listReadBreaches = ({
  tests,
  unloaded,
  uninstalled,
  unread,
  stopped = [],
}: VitestTests): Array<Breach> => [
  // A Vitest that stopped found no test for the reason it gives
  ...(tests.length === 0 && stopped.length === 0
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
  ...stopped.map(({ configuration, error }) =>
    createBreach(
      'requirements/traceability/test-names/vitest-stopped',
      configuration,
      `Vitest stopped before it loaded a test: ${error}`,
      SEE_VITEST,
      'run vitest list with it to read the whole error, then fix it',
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

  // What Vitest was asked, the blocks it names no test for, and the rules that looked for none. The test
  // files are loaded only when their text, read in less time, leaves a block with no test
  const readBlocks = (): {
    readonly breaches: Array<Breach>
    readonly stopped: Array<StoppedRule>
  } => {
    const parsed = askVitest('parsed')

    if (listBlockBreaches(parsed.tests).length === 0)
      return { breaches: listReadBreaches(parsed), stopped: [] }

    const loaded = askVitest('loaded')
    const tests = [...parsed.tests, ...loaded.tests]
    const missing = listBlockBreaches(tests)
    const [by] = listReadBreaches(loaded).filter(
      ({ rule }) => rule === 'requirements/traceability/test-names/vitest-stopped',
    )

    // Once Vitest stopped, a block with no test is one it never looked for, in any file of the project
    if (by !== undefined)
      return {
        breaches: listReadBreaches({ ...loaded, tests, unread: [] }),
        stopped: BLOCK_RULES.map((rule) => ({ rule, path: '.', by })),
      }

    return {
      breaches: [
        // A file whose tests are not read matters only to a block still looked for
        ...listReadBreaches({
          ...loaded,
          tests,
          unread: missing.length === 0 ? [] : loaded.unread,
        }),
        ...missing,
      ],
      stopped: [],
    }
  }
  const read = doneSlices.length === 0 ? { breaches: [], stopped: [] } : readBlocks()
  const applied = applyPendingList(
    [...read.breaches, ...invalidPrds, ...empty].map((breach) =>
      createRuleFailure(TEST_NAMES_CHARACTERISTICS_BY_RULE, breach),
    ),
    pending,
    (path) =>
      createRuleFailure(TEST_NAMES_CHARACTERISTICS_BY_RULE, {
        rule: 'requirements/traceability/test-names/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    [
      ...read.stopped,
      // A prd.json of another shape names no block to look for
      ...invalidPrds.flatMap((by) => BLOCK_RULES.map((rule) => ({ rule, path: by.path, by }))),
    ],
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
    failures: applied.failures.toSorted(compareBreaches),
    notices: [...applied.notices, ...notices],
  }
}
