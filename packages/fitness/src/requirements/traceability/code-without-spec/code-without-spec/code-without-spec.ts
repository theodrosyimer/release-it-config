/**
 * Code without a spec (prd.json fitness/requirements/traceability/code-without-spec): every file of
 * code is reached by a test that comes from a scenario, a guarantee or an invariant a prd.json holds,
 * or by one of a kind that needs none; the configuration package's needs no test.
 */
import { posix } from 'node:path'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { LocatedTests, ReadTests } from '#/helpers/located-tests/located-tests'
import { CONFIGURATION_FOLDER, needsNoSpec } from '#/helpers/needs-no-spec/needs-no-spec'
import { readFileTests } from '#/helpers/read-file-tests/read-file-tests'
import type { WrittenTest } from '#/helpers/read-written-tests/read-written-tests'
import type { ResolveModules } from '#/helpers/resolve-modules/resolve-modules'
import { createSourceGraph } from '#/helpers/source-graph/source-graph'
import type { SourceGraph } from '#/helpers/source-graph/source-graph'
import {
  findNamedBlock,
  isSpecified,
  readSpecifiedBlocks,
} from '#/helpers/specified-blocks/specified-blocks'
import { listCode } from '#/requirements/traceability/code-without-spec/list-code/list-code'
import type { ProjectFile } from '#/requirements/traceability/code-without-spec/list-code/list-code'
import { createIsSettings } from '#/requirements/traceability/code-without-spec/settings-files/settings-files'
import type { AtRisk, CheckResult, Failure, Notice, PackageManifest } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const CODE_WITHOUT_SPEC_RULES = [
  'requirements/traceability/code-without-spec/file-without-test',
  'requirements/traceability/code-without-spec/file-without-scenario',
  'requirements/traceability/code-without-spec/no-test-read',
  'requirements/traceability/code-without-spec/no-file-read',
  'requirements/traceability/code-without-spec/pending-entry-fixed',
] as const

type CodeWithoutSpecRule = (typeof CODE_WITHOUT_SPEC_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (code-without-spec.decisions.json, checklist-characteristic).
 */
export const CODE_WITHOUT_SPEC_CHARACTERISTICS_BY_RULE = {
  'requirements/traceability/code-without-spec/file-without-test': [
    'requirements.traceability',
    'delivery.verification',
  ],
  'requirements/traceability/code-without-spec/file-without-scenario': [
    'requirements.traceability',
  ],
  'requirements/traceability/code-without-spec/no-test-read': ['requirements.traceability'],
  'requirements/traceability/code-without-spec/no-file-read': ['requirements.traceability'],
  'requirements/traceability/code-without-spec/pending-entry-fixed': ['requirements.traceability'],
} as const satisfies Record<CodeWithoutSpecRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const CODE_WITHOUT_SPEC_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  { input: 'the tests Vitest names', emptyScenarios: ['Vitest finds no test'] },
  { input: "the project's prd.json files", emptyScenarios: ['A project with no prd.json'] },
  { input: 'the pending list', emptyScenarios: ['Every file is reached by the test it needs'] },
] as const

export interface CodeWithoutSpecInput {
  /** Every file git lists, those outside the scope too: a test anywhere may reach a file in it. */
  readonly files: ReadonlyArray<ProjectFile>
  readonly packages: ReadonlyArray<PackageManifest>
  /** Resolves the modules a source loads to files of the project. */
  readonly resolveModules: ResolveModules
  readonly pending: ReadonlyArray<{ readonly rule: CodeWithoutSpecRule; readonly path: string }>
  /** The faults known already: the test files are loaded only when the run finds another. */
  readonly known?: ReadonlyArray<{ readonly rule: CodeWithoutSpecRule; readonly path: string }>
  /** Asks the project's Vitest for its tests, which a scoped run never does. */
  readonly readTests: ReadTests
  /** A scoped run's folders: only what they hold is judged. */
  readonly scope?: ReadonlyArray<string>
}

// Where a failure of a file sends its reader: the rule that says how its specs are written
const SEE_SPECS = 'rules/specs-before-tests-for-existing-code.md'

type JudgedRule = 'file-without-test' | 'file-without-scenario'

// What each rule says of a file, and its fix
const WORDS_BY_RULE = {
  'file-without-test': {
    problem:
      'no test that runs reaches it, by an import or as a process: nothing proves what it does',
    fix: 'extract its specs, each behavior a scenario of a prd.json, then write the tests from them',
  },
  'file-without-scenario': {
    problem:
      'no test that reaches it is named after a scenario, a guarantee or an invariant a prd.json holds: no spec says what it does',
    fix: "extract its specs, each behavior a scenario of a prd.json, then write its tests again under describe('<slice id>') > describe('Scenario: <the scenario>')",
  },
} as const satisfies Record<JudgedRule, { readonly problem: string; readonly fix: string }>

const createFileFailure = (rule: JudgedRule, path: string): Failure =>
  createRuleFailure(CODE_WITHOUT_SPEC_CHARACTERISTICS_BY_RULE, {
    rule: `requirements/traceability/code-without-spec/${rule}`,
    path,
    ...WORDS_BY_RULE[rule],
    see: SEE_SPECS,
  })

// The failure of a read that found nothing, for the project
const createEmptyFailure = (rule: 'no-test-read' | 'no-file-read', problem: string): Failure =>
  createRuleFailure(CODE_WITHOUT_SPEC_CHARACTERISTICS_BY_RULE, {
    rule: `requirements/traceability/code-without-spec/${rule}`,
    path: '.',
    problem,
    see: 'fitness-functions reference, §6.2, silent passes on empty matches',
  })

const NO_TEST_FAILURE = createEmptyFailure(
  'no-test-read',
  'Vitest finds no test: an empty read is a broken read',
)

const createNotice = (rule: JudgedRule, path: string, message: string): Notice => ({
  rule: `requirements/traceability/code-without-spec/${rule}`,
  path,
  message,
})

const NO_PRD_NOTICE = createNotice(
  'file-without-scenario',
  '.',
  'the rule read nothing: the project holds no prd.json',
)

// The failure of an entry of the pending list that matches no fault any more
const createFixedFailure = (path: string): Failure =>
  createRuleFailure(CODE_WITHOUT_SPEC_CHARACTERISTICS_BY_RULE, {
    rule: 'requirements/traceability/code-without-spec/pending-entry-fixed',
    path,
    problem: 'it is listed as pending and no longer fails',
    fix: 'remove it from the pending list',
    see: 'rules/new-convention-ships-with-its-check.md',
  })

// A test as either reading gives it, a title its text does not say undefined
type JudgedTest = Pick<WrittenTest, 'ancestors' | 'runs'> & { readonly file: string }

// The files the tests' files reach, each followed once however many tests it holds
const listReachedFiles = (
  tests: ReadonlyArray<{ readonly file: string }>,
  graph: SourceGraph,
): ReadonlySet<string> =>
  new Set(
    [...new Set(tests.map(({ file }) => file))].flatMap((file) => [...graph.listReached(file)]),
  )

// A file Vitest runs by its name, whose tests a scoped run reads
const VITEST_FILE = /\.test\.[cm]?[jt]sx?$/

// The tests a scoped run reads from the text of each test file that reaches the code it judges, and
// of the scenarios file it calls
const readScopedTests = (
  files: ReadonlyArray<ProjectFile>,
  code: ReadonlyArray<ProjectFile>,
  graph: SourceGraph,
): Array<JudgedTest> => {
  const textByPath = new Map(files.map(({ path, text }) => [path, text]))

  return files
    .filter(({ path }) => VITEST_FILE.test(path))
    .filter(({ path }) => {
      const reached = graph.listReached(path)

      return code.some((file) => reached.has(file.path))
    })
    .flatMap(({ path }) =>
      readFileTests(path, (file) => textByPath.get(file) ?? '', graph.listImported(path)),
    )
}

// The code of a slice: a spec says what it does, whatever else tests it
const SLICE_CODE = /(?:^|\/)slices\//

// The tests a run reads, and the configurations whose tests Vitest could not
type TestsRead = {
  readonly tests: ReadonlyArray<JudgedTest>
  readonly unread: ReadonlyArray<string>
}

// What Vitest answers, and the configurations it could not read the tests of: one it cannot load, one
// whose folder installs no Vitest, one whose Vitest stopped before it read a test
const toTestsRead = ({ tests, unloaded, uninstalled, stopped = [] }: LocatedTests): TestsRead => ({
  tests,
  unread: [
    ...unloaded,
    ...uninstalled,
    ...stopped.map(({ configuration }) => configuration),
  ].toSorted(),
})

// The test files of the configurations that were not read: those under one that no other names
const listUnreadFiles = (
  files: ReadonlyArray<ProjectFile>,
  tests: ReadonlyArray<JudgedTest>,
  unread: ReadonlyArray<string>,
): Array<{ readonly file: string }> => {
  const named = new Set(tests.map(({ file }) => file))
  const folders = unread.map((configuration) => posix.dirname(configuration))

  return files
    .filter(({ path }) => VITEST_FILE.test(path) && !named.has(path) && isInScope(folders, path))
    .map(({ path }) => ({ file: path }))
}

/** The check as the runner runs it: its failures, and its notices. */
export const checkCodeWithoutSpec = ({
  files,
  packages,
  pending,
  known,
  readTests,
  resolveModules,
  scope,
}: CodeWithoutSpecInput): CheckResult => {
  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createEmptyFailure(
          'no-file-read',
          'the check read no file: an empty read is a broken read',
        ),
      ],
      notices: [],
    }
  const graph = createSourceGraph(files, packages, resolveModules)
  const isSettings = createIsSettings(
    new Map(files.map(({ path, text }) => [path, text])),
    graph.listImporters,
  )
  const blocks = readSpecifiedBlocks(files)
  const code = listCode(files, scope).filter(
    ({ path }) => !isSettings(path) && !isInScope([CONFIGURATION_FOLDER], path),
  )

  // With no code to test, no test is read, and no fault of the list is left
  if (code.length === 0)
    return {
      failures: applyPendingList([], pending, createFixedFailure).failures,
      notices: (['file-without-test', 'file-without-scenario'] as const).map((rule) =>
        createNotice(rule, '.', 'the rule read nothing: the project holds no code to test'),
      ),
    }

  const judge = ({ tests, unread }: TestsRead): CheckResult => {
    const running = tests.filter(({ runs }) => runs)
    const tested = listReachedFiles(running, graph)
    const specified = listReachedFiles(
      running.filter(({ ancestors }) => isSpecified(blocks, ancestors)),
      graph,
    )
    const testedAlone = listReachedFiles(running.filter(needsNoSpec), graph)
    const unproven = code.filter(
      ({ path }) => !specified.has(path) && (SLICE_CODE.test(path) || !testedAlone.has(path)),
    )
    // The tests that prove no spec, among those that reach a file still unproven
    const unspecified = running
      .filter(({ ancestors }) => !isSpecified(blocks, ancestors))
      .filter(({ file }) => {
        const reached = graph.listReached(file)

        return unproven.some(({ path }) => reached.has(path))
      })
    // Those of a block no prd.json read holds, which one that was not read may hold
    const unheld = unspecified.filter(
      ({ ancestors }) => blocks.unreadable.length > 0 && findNamedBlock(ancestors) !== undefined,
    )
    // Those with a title their text does not say
    const unclear = unspecified.filter(({ ancestors }) => ancestors.includes(undefined))
    const unjudged = listReachedFiles(
      [
        ...unheld,
        ...unclear,
        ...listUnreadFiles(files, tests, unread),
        // With no prd.json, no test can be named after what one holds
        ...(blocks.isAbsent ? running : []),
      ],
      graph,
    )
    // An empty read of the tests is a fault of its own, unless Vitest said why it read none
    const isEmpty = scope === undefined && tests.length === 0 && unread.length === 0

    return {
      failures: applyPendingList(
        [
          ...(isEmpty ? [NO_TEST_FAILURE] : []),
          ...unproven
            .filter(({ path }) => !unjudged.has(path))
            .map(({ path }) =>
              createFileFailure(
                tested.has(path) ? 'file-without-scenario' : 'file-without-test',
                path,
              ),
            ),
        ],
        // Nothing says that the fault of a file that was not judged is fixed
        pending.filter(({ path }) => !unjudged.has(path)),
        createFixedFailure,
      ).failures,
      notices: [
        ...(blocks.isAbsent ? [NO_PRD_NOTICE] : []),
        ...unread.map((path) =>
          createNotice(
            'file-without-test',
            path,
            'Vitest could not read its tests, so the files they reach were not judged',
          ),
        ),
        ...(unheld.length === 0 ? [] : blocks.unreadable).map((path) =>
          createNotice(
            'file-without-scenario',
            path,
            'it could not be read, so a file whose tests name what no other prd.json holds was not judged',
          ),
        ),
        ...[...new Set(unclear.map(({ file }) => file))].map((path) =>
          createNotice(
            'file-without-scenario',
            path,
            'its text does not say whether it holds a scenario: the full run judges the files it reaches',
          ),
        ),
      ],
    }
  }

  if (scope !== undefined) return judge({ tests: readScopedTests(files, code, graph), unread: [] })
  const parsed = toTestsRead(readTests('parsed'))
  const result = judge(parsed)

  // The test files are loaded, which takes several times as long, only when their text leaves a file
  // unproven that is not known to be: a title may be built as its file loads
  const isKnown = ({ rule, path }: Failure): boolean =>
    known?.some((entry) => entry.rule === rule && entry.path === path) === true

  if (result.failures.every(isKnown)) return result
  const loaded = toTestsRead(readTests('loaded'))

  return judge({ tests: [...parsed.tests, ...loaded.tests], unread: loaded.unread })
}
