/**
 * Specified tests (prd.json fitness/requirements/traceability/specified-tests): every test sits under
 * the scenario, the guarantee or the invariant of a prd.json that asks for it, or is of a kind that
 * needs none, so no test is written to satisfy the code.
 */
import { posix } from 'node:path'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listLoadedModules } from '#/helpers/list-loaded-modules/list-loaded-modules'
import type { LocatedTests, ReadTests } from '#/helpers/located-tests/located-tests'
import { needsNoSpec } from '#/helpers/needs-no-spec/needs-no-spec'
import { isOtherLanguageProgram, isScript } from '#/helpers/program-files/program-files'
import { SCENARIOS_FILE, readFileTests } from '#/helpers/read-file-tests/read-file-tests'
import type { WrittenTest } from '#/helpers/read-written-tests/read-written-tests'
import type { ResolveModules } from '#/helpers/resolve-modules/resolve-modules'
import {
  findNamedBlock,
  isSpecified,
  readSpecifiedBlocks,
} from '#/helpers/specified-blocks/specified-blocks'
import type { AtRisk, CheckResult, Failure, Notice } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const SPECIFIED_TESTS_RULES = [
  'requirements/traceability/specified-tests/test-without-scenario',
  'requirements/traceability/specified-tests/no-test-read',
  'requirements/traceability/specified-tests/pending-entry-fixed',
] as const

type SpecifiedTestsRule = (typeof SPECIFIED_TESTS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (specified-tests.decisions.json, checklist-characteristic).
 */
export const SPECIFIED_TESTS_CHARACTERISTICS_BY_RULE = {
  'requirements/traceability/specified-tests/test-without-scenario': ['requirements.traceability'],
  'requirements/traceability/specified-tests/no-test-read': ['requirements.traceability'],
  'requirements/traceability/specified-tests/pending-entry-fixed': ['requirements.traceability'],
} as const satisfies Record<SpecifiedTestsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const SPECIFIED_TESTS_INPUTS = [
  { input: 'the tests Vitest names', emptyScenarios: ['Vitest finds no test'] },
  { input: "the project's prd.json files", emptyScenarios: ['A project with no prd.json'] },
  { input: 'the pending list', emptyScenarios: ['Every test sits under its spec, or needs none'] },
] as const

type Entry = { readonly rule: SpecifiedTestsRule; readonly path: string }

export interface SpecifiedTestsInput {
  /** The project's prd.json files, its tests and the scenarios files they call, wherever they sit. */
  readonly files: ReadonlyArray<{ readonly path: string; readonly text: string }>
  readonly pending: ReadonlyArray<Entry>
  /** The faults known already: the test files are loaded only when the run finds another. */
  readonly known?: ReadonlyArray<Entry>
  /** Asks the project's Vitest for its tests, which a scoped run never does. */
  readonly readTests: ReadTests
  /** Resolves the modules a test file loads, the scenarios file it calls among them. */
  readonly resolveModules: ResolveModules
  /** A scoped run's folders: only what they hold is judged. */
  readonly scope?: ReadonlyArray<string>
}

// A test as either reading gives it, a title its text does not say undefined
type JudgedTest = Pick<WrittenTest, 'ancestors' | 'title'> & { readonly file: string }

// Where the failure of a test sends its reader: the rule that says which blocks a test sits in
const SEE_NAMES = 'rules/naming-conventions.md, "Test names"'

const createTestFailure = (path: string, problem: string, fix: string): Failure =>
  createRuleFailure(SPECIFIED_TESTS_CHARACTERISTICS_BY_RULE, {
    rule: 'requirements/traceability/specified-tests/test-without-scenario',
    path,
    problem,
    fix,
    see: SEE_NAMES,
  })

const createNotice = (path: string, message: string): Notice => ({
  rule: 'requirements/traceability/specified-tests/test-without-scenario',
  path,
  message,
})

// The failure of a test: it names a block no prd.json holds, or none at all
const createUnspecifiedFailure = ({ file, ancestors, title = '…' }: JudgedTest): Failure => {
  const named = findNamedBlock(ancestors)

  if (named === undefined)
    return createTestFailure(
      file,
      `the test ${[...ancestors, title].join(' > ')} sits under no Scenario, Guarantee or Invariant block: no spec asks for it`,
      "write its scenario in a prd.json first, then write the test under describe('<slice id>') > describe('Scenario: <the scenario>')",
    )
  const block = named.owner === undefined ? named.title : `${named.owner} > ${named.title}`

  return createTestFailure(
    file,
    `the test ${title} sits under ${block}, which no prd.json holds: no spec asks for it`,
    'give the test an id and a title a prd.json holds, written there first when the behavior is new',
  )
}

// A test's name in any language: container-state.test.sh
const TEST_FILE = /\.test\.\w+$/

// A test in TypeScript, which vitest-membership reports when no Vitest project runs it
const TYPESCRIPT = /\.[cm]?tsx?$/

const isOtherRunners = (file: { readonly path: string; readonly text: string }): boolean =>
  !TYPESCRIPT.test(file.path) && (isScript(file.path) || isOtherLanguageProgram(file))

const createOtherRunnerFailure = (path: string): Failure =>
  createTestFailure(
    path,
    'Vitest does not run it, so no scenario names its tests: no spec asks for them',
    'write its scenarios in a prd.json first, then their tests for Vitest, which start the code as a process',
  )

/**
 * The files the check reads: every prd.json and scenarios file, which a test anywhere may name, and the
 * tests in the scope.
 *
 * @param scope - A scoped run's folders.
 */
export const createIsRead =
  (scope: ReadonlyArray<string> | undefined) =>
  (path: string): boolean =>
    posix.basename(path) === 'prd.json' ||
    SCENARIOS_FILE.test(path) ||
    (TEST_FILE.test(path) && isInScope(scope, path))

// The tests a run reads, and what Vitest could not read the tests of
type TestsRead = {
  readonly tests: ReadonlyArray<JudgedTest>
  readonly unread: ReadonlyArray<string>
}

// What Vitest answers, and what it could not read the tests of: a configuration it cannot load, one
// whose folder installs no Vitest, one whose Vitest stopped before it read a test, and a test file
const toTestsRead = ({
  tests,
  unloaded,
  uninstalled,
  unread,
  stopped = [],
}: LocatedTests): TestsRead => ({
  tests,
  unread: [
    ...unloaded,
    ...uninstalled,
    ...stopped.map(({ configuration }) => configuration),
    ...unread,
  ],
})

// The failure of an entry of the pending list that matches no fault any more
const createFixedFailure = (path: string): Failure =>
  createRuleFailure(SPECIFIED_TESTS_CHARACTERISTICS_BY_RULE, {
    rule: 'requirements/traceability/specified-tests/pending-entry-fixed',
    path,
    problem: 'it is listed as pending and no longer fails',
    fix: 'remove it from the pending list',
    see: 'rules/new-convention-ships-with-its-check.md',
  })

const NO_TEST_FAILURE = createRuleFailure(SPECIFIED_TESTS_CHARACTERISTICS_BY_RULE, {
  rule: 'requirements/traceability/specified-tests/no-test-read',
  path: '.',
  problem: 'Vitest finds no test: an empty read is a broken read',
  see: 'fitness-functions reference, §6.2, silent passes on empty matches',
})

/** The check as the runner runs it: its failures, and its notices. */
export const checkSpecifiedTests = ({
  files,
  pending,
  known,
  readTests,
  resolveModules,
  scope,
}: SpecifiedTestsInput): CheckResult => {
  const blocks = readSpecifiedBlocks(files)

  // With no prd.json, no test can be named after what one holds
  if (blocks.isAbsent)
    return {
      failures: [],
      notices: [createNotice('.', 'the rule read nothing: the project holds no prd.json')],
    }
  const testFiles = files.filter(({ path }) => TEST_FILE.test(path) && isInScope(scope, path))

  const judge = ({ tests, unread }: TestsRead): CheckResult => {
    const run = new Set(tests.map(({ file }) => file))
    // A configuration that was not read may run any test file of its folder that no other names
    const unreadFolders = unread.map((path) => (TEST_FILE.test(path) ? path : posix.dirname(path)))
    const isUnread = (path: string): boolean => !run.has(path) && isInScope(unreadFolders, path)
    const unspecified = tests.filter(
      (test) => !isSpecified(blocks, test.ancestors) && !needsNoSpec(test),
    )
    // Those in a block whose title their text does not say
    const isUnclear = ({ ancestors }: JudgedTest): boolean => ancestors.includes(undefined)
    // Those of a block no prd.json read holds, which one that was not read may hold
    const isUnheld = ({ ancestors }: JudgedTest): boolean =>
      blocks.unreadable.length > 0 && findNamedBlock(ancestors) !== undefined

    return {
      failures: applyPendingList(
        [
          // An empty read of the tests is a fault of its own, unless Vitest said why it read none
          ...(scope === undefined && tests.length === 0 && unread.length === 0
            ? [NO_TEST_FAILURE]
            : []),
          ...unspecified
            .filter((test) => !isUnclear(test) && !isUnheld(test))
            .map(createUnspecifiedFailure),
          ...testFiles
            .filter((file) => isOtherRunners(file) && !run.has(file.path) && !isUnread(file.path))
            .map(({ path }) => createOtherRunnerFailure(path)),
        ],
        // Nothing says that the fault of a file that was not judged is fixed
        pending.filter(
          ({ path }) =>
            !isUnread(path) &&
            !unspecified.some((test) => test.file === path && (isUnclear(test) || isUnheld(test))),
        ),
        createFixedFailure,
      ).failures,
      notices: [
        ...unread.map((path) =>
          createNotice(path, 'Vitest could not read its tests, so they were not judged'),
        ),
        ...(unspecified.some(isUnheld) ? blocks.unreadable : []).map((path) =>
          createNotice(
            path,
            'it could not be read, so a test named after what no other prd.json holds was not judged',
          ),
        ),
        ...[...new Set(unspecified.filter(isUnclear).map(({ file }) => file))].map((path) =>
          createNotice(
            path,
            'its text does not say whether each test has a scenario: the full run judges it',
          ),
        ),
      ],
    }
  }

  const textByPath = new Map(files.map(({ path, text }) => [path, text]))

  if (scope !== undefined)
    return judge({
      tests: testFiles
        .filter(({ path }) => isScript(path))
        .flatMap(({ path, text }) =>
          readFileTests(
            path,
            (file) => textByPath.get(file) ?? '',
            resolveModules(
              path,
              listLoadedModules(path, text).map(({ specifier }) => specifier),
            ),
          ),
        ),
      unread: [],
    })
  const result = judge(toTestsRead(readTests('parsed')))

  // The test files are loaded, which takes several times as long, only when their text leaves a failure
  // that is not known: a title may be built as its file loads
  const isKnown = ({ rule, path }: Failure): boolean =>
    known?.some((entry) => entry.rule === rule && entry.path === path) === true

  return result.failures.every(isKnown) ? result : judge(toTestsRead(readTests('loaded')))
}
