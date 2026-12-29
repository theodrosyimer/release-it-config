/**
 * Slice joins (prd.json fitness/maintainability/modularity/slice-joins): No slice joins tables: each view reads the one table projected for it, and only reporting joins.
 */

import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { findSqlTexts } from '#/helpers/find-sql-texts/find-sql-texts'
import { getSlice } from '#/helpers/get-slice/get-slice'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import { findMatches } from '#/helpers/read-texts/read-texts'
import { findOptions } from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const SLICE_JOINS_RULES = [
  'maintainability/modularity/slice-joins/join-in-slice',
  'maintainability/modularity/slice-joins/pending-entry-fixed',
  'maintainability/modularity/slice-joins/no-source-file-read',
] as const

type SliceJoinsRule = (typeof SLICE_JOINS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (slice-joins.decisions.json, checklist-characteristic).
 */
export const SLICE_JOINS_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/slice-joins/join-in-slice': ['maintainability.modularity'],
  'maintainability/modularity/slice-joins/pending-entry-fixed': ['maintainability.modularity'],
  'maintainability/modularity/slice-joins/no-source-file-read': ['maintainability.modularity'],
} as const satisfies Record<SliceJoinsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const SLICE_JOINS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface SliceJoinsInput extends JudgedInput<SliceJoinsRule> {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
}

// Where each failure sends its reader: the note that states the rule
const SEE_RULE = 'read-model invariants note (20260825021920), §2.2, No joins within a module'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'join-in-slice': 'no context home holds a slice' } as const

type ContentRule = keyof typeof NOTHING_READ

const JOINS: ReadonlySet<string> = new Set([
  'innerJoin',
  'leftJoin',
  'rightJoin',
  'fullJoin',
  'crossJoin',
])
const LEFT_OUT = /\/reporting\/|\.(?:test|fixture)\.ts$/
const RELATIONAL_QUERY = /\.query\.\w+\.(?:findMany|findFirst)$/

// Whether a call joins: a join method, or a relational query with relations
const joins = ({ expression, arguments: [options] }: ts.CallExpression): boolean =>
  ts.isPropertyAccessExpression(expression) &&
  (JOINS.has(expression.name.text) ||
    (RELATIONAL_QUERY.test(expression.getText()) &&
      options !== undefined &&
      findOptions(options, 'with').length > 0))

// The lines of a file that join tables, each once
const getJoinLines = ({ path, file }: ParsedSource): Array<number> => {
  const lines = [
    // A chain starts on its first line: a join is where its own name is
    ...collectNodes(file)
      .filter(ts.isCallExpression)
      .filter(joins)
      .map(({ expression }) =>
        getLine(file, ts.isPropertyAccessExpression(expression) ? expression.name : expression),
      ),
    ...findSqlTexts(path, file)
      .flatMap((read) => findMatches(read, /\b(join)\b/gi))
      .map(({ line }) => line),
  ]

  return [...new Set(lines)].toSorted((one, other) => one - other)
}

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { contexts }: SliceJoinsInput,
): Judgement<ContentRule> => {
  const files = sources.filter(({ path }) => getSlice(contexts, path) !== undefined)

  return {
    breaches: files
      .filter(({ path }) => !LEFT_OUT.test(path))
      .map(parseSource)
      .flatMap((source) =>
        getJoinLines(source).map((line) => ({
          rule: 'join-in-slice',
          path: source.path,
          problem: `line ${String(line)} joins tables in a slice: the view depends on tables other views own`,
          fix: 'project what the view shows into its own table, or move a report under reporting/',
          see: SEE_RULE,
        })),
      ),
    unread: files.length > 0 ? [] : ['join-in-slice'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkSliceJoins = (input: SliceJoinsInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/slice-joins',
      characteristicsByRule: SLICE_JOINS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
