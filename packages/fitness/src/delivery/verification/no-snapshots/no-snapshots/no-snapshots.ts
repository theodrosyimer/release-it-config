/**
 * No snapshots (prd.json fitness/delivery/verification/no-snapshots): No test asserts with a snapshot, which vitest -u rewrites to what the code now does: a test compares with a value its author wrote.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const NO_SNAPSHOTS_RULES = [
  'delivery/verification/no-snapshots/snapshot-asserted',
  'delivery/verification/no-snapshots/pending-entry-fixed',
  'delivery/verification/no-snapshots/no-source-read',
] as const

type NoSnapshotsRule = (typeof NO_SNAPSHOTS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (no-snapshots.decisions.json, checklist-characteristic).
 */
export const NO_SNAPSHOTS_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/no-snapshots/snapshot-asserted': ['delivery.verification'],
  'delivery/verification/no-snapshots/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/no-snapshots/no-source-read': ['delivery.verification'],
} as const satisfies Record<NoSnapshotsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const NO_SNAPSHOTS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type NoSnapshotsInput = JudgedInput<NoSnapshotsRule>

// Where each failure sends its reader: the note's section that states the rule
const SEE_RULE = 'Property-Based Testing in TypeScript, §6.2: snapshot tests rejected outright'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'snapshot-asserted': 'no source is a test' } as const

type ContentRule = keyof typeof NOTHING_READ

const TEST = /\.test\.tsx?$/
const SNAPSHOT_MATCHER = /^toMatch(?:Inline|File)?Snapshot$/

// The matcher a call is, when it is a snapshot's: toMatchSnapshot in expect(…).toMatchSnapshot()
const findMatcher = (node: ts.Node): Array<ts.MemberName> =>
  ts.isCallExpression(node) &&
  ts.isPropertyAccessExpression(node.expression) &&
  SNAPSHOT_MATCHER.test(node.expression.name.text)
    ? [node.expression.name]
    : []

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const tests = sources.filter(({ path }) => TEST.test(path))

  return {
    breaches: tests
      // A text that names no snapshot is not parsed
      .filter(({ text }) => text.includes('Snapshot'))
      .map(parseSource)
      .flatMap(({ path, file }) =>
        collectNodes(file)
          .flatMap(findMatcher)
          .map((matcher) => ({
            rule: 'snapshot-asserted',
            path,
            problem: `${matcher.text} on line ${String(getLine(file, matcher))} compares with a snapshot: vitest -u rewrites it to what the code now does, so it cannot fail the gate`,
            fix: 'compare with the expected value',
            see: SEE_RULE,
          })),
      ),
    unread: tests.length > 0 ? [] : ['snapshot-asserted'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkNoSnapshots = (input: NoSnapshotsInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/no-snapshots',
      characteristicsByRule: NO_SNAPSHOTS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
