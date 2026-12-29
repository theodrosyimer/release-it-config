/**
 * Test mocks (prd.json fitness/maintainability/testability/test-mocks): no file mocks a module, and none
 * mocks a function but a component test, so a test runs the code its project runs.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { parseSource } from '#/helpers/parse-source/parse-source'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const TEST_MOCKS_RULES = [
  'maintainability/testability/test-mocks/module-mock',
  'maintainability/testability/test-mocks/function-mock-outside-a-component-test',
  'maintainability/testability/test-mocks/pending-entry-fixed',
  'maintainability/testability/test-mocks/no-source-read',
] as const

type TestMocksRule = (typeof TEST_MOCKS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (test-mocks.decisions.json, checklist-characteristic).
 */
export const TEST_MOCKS_CHARACTERISTICS_BY_RULE = {
  'maintainability/testability/test-mocks/module-mock': ['maintainability.testability'],
  'maintainability/testability/test-mocks/function-mock-outside-a-component-test': [
    'maintainability.testability',
  ],
  'maintainability/testability/test-mocks/pending-entry-fixed': ['maintainability.testability'],
  'maintainability/testability/test-mocks/no-source-read': ['maintainability.testability'],
} as const satisfies Record<TestMocksRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const TEST_MOCKS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the calls they make', emptyScenarios: ['A rule that read nothing'] },
  { input: 'the pending list', emptyScenarios: ['A call that is no mock'] },
] as const

export type TestMocksInput = JudgedInput<TestMocksRule>

// Where a failure sends its reader: the rule the owner states
const SEE_MODULE_MOCK = 'CLAUDE.md, Testing, "No mocks ever"'

const SEE_FUNCTION_MOCK = 'CLAUDE.md, Testing, "vi.fn() ONLY for React component callback props"'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'module-mock': "the members' files make no call",
  'function-mock-outside-a-component-test': "the members' files make no call",
} as const

type ContentRule = keyof typeof NOTHING_READ

const MODULE_MOCKS: ReadonlySet<string> = new Set(['vi.mock', 'vi.doMock', 'jest.mock'])

// A text that names no mock is not parsed
const NAMES_A_MOCK = /\b(?:mock|doMock|fn)\b/

// What each call of the form <object>.<method>() of a source calls, `vi.mock`
const listCallees = (source: JudgedFile): Array<string> =>
  collectNodes(parseSource(source).file)
    .filter(ts.isCallExpression)
    .flatMap(({ expression }) =>
      ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)
        ? [`${expression.expression.text}.${expression.name.text}`]
        : [],
    )

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const calls = sources
    .filter(({ text }) => NAMES_A_MOCK.test(text))
    .flatMap((source) => listCallees(source).map((callee) => ({ path: source.path, callee })))

  return {
    breaches: [
      ...calls
        .filter(({ callee }) => MODULE_MOCKS.has(callee))
        .map(({ path, callee }) => ({
          rule: 'module-mock' as const,
          path,
          problem: `it calls ${callee}`,
          fix: 'wire a fake of the port in its place',
          see: SEE_MODULE_MOCK,
        })),
      ...calls
        .filter(({ path, callee }) => callee === 'vi.fn' && !path.endsWith('.tsx'))
        .map(({ path }) => ({
          rule: 'function-mock-outside-a-component-test' as const,
          path,
          problem: 'it calls vi.fn outside a .tsx file',
          fix: 'use a fake, or a spy on a real implementation',
          see: SEE_FUNCTION_MOCK,
        })),
    ],
    // Read until a file makes a call, the first one most often
    unread: sources.some((source) => listCallees(source).length > 0)
      ? []
      : ['module-mock', 'function-mock-outside-a-component-test'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkTestMocks = (input: TestMocksInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/testability/test-mocks',
      characteristicsByRule: TEST_MOCKS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
