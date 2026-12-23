/**
 * Error files (prd.json fitness/maintainability/modularity/error-files): Two error classes or more sit in a <name>.errors.ts, never in the file that uses them; one alone may stay there.
 */
import { posix } from 'node:path'

import { isTestCode } from '#/helpers/is-test-code/is-test-code'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { isErrorName, listSubclasses } from '#/helpers/list-subclasses/list-subclasses'
import type { Subclass } from '#/helpers/list-subclasses/list-subclasses'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ERROR_FILES_RULES = [
  'maintainability/modularity/error-files/errors-outside-errors-file',
  'maintainability/modularity/error-files/error-file-misnamed',
  'maintainability/modularity/error-files/pending-entry-fixed',
  'maintainability/modularity/error-files/no-source-read',
] as const

type ErrorFilesRule = (typeof ERROR_FILES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (error-files.decisions.json, checklist-characteristic).
 */
export const ERROR_FILES_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/error-files/errors-outside-errors-file': [
    'maintainability.modularity',
    'maintainability.analysability',
  ],
  'maintainability/modularity/error-files/error-file-misnamed': [
    'maintainability.analysability',
    'maintainability.modularity',
  ],
  'maintainability/modularity/error-files/pending-entry-fixed': ['maintainability.modularity'],
  'maintainability/modularity/error-files/no-source-read': ['maintainability.modularity'],
} as const satisfies Record<ErrorFilesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ERROR_FILES_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type ErrorFilesInput = JudgedInput<ErrorFilesRule>

// Where each failure sends its reader: the note's section that states the rule
const SEE_RULE = 'code-architecture, ERRORS'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'errors-outside-errors-file': 'no source declares an error class',
  'error-file-misnamed': 'no file is named .errors.ts or .error.ts',
} as const

type ContentRule = keyof typeof NOTHING_READ

const ERRORS_FILE = /\.errors\.tsx?$/
const MISNAMED = /\.error(?=\.tsx?$)/

// Whether a class is an error by what it extends: a class named for one, or one that reaches it,
// across files by name. A class seen twice in its own chain ends it
const reachesError = (
  parent: string,
  parents: ReadonlyMap<string, string>,
  seen: ReadonlyArray<string> = [],
): boolean => {
  if (isErrorName(parent)) return true
  const next = parents.get(parent)

  return (
    next !== undefined && !seen.includes(parent) && reachesError(next, parents, [...seen, parent])
  )
}

// StoreClosedError, StoreFullError and StoreGoneError
const listNames = (errors: ReadonlyArray<Subclass>): string =>
  new Intl.ListFormat('en-GB').format(errors.map(({ name }) => name))

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const classes = listSubclasses(sources)
  const parents = new Map(classes.map(({ name, parent }) => [name, parent]))
  const errors = classes.filter(({ parent }) => reachesError(parent, parents))
  const paths = sources.map(({ path }) => path).filter((path) => !isTestCode(path))
  const misnamed = paths.filter((path) => MISNAMED.test(path))

  return {
    breaches: [
      ...paths
        .filter((path) => !ERRORS_FILE.test(path))
        .map((path) => ({ path, declared: errors.filter((error) => error.path === path) }))
        .filter(({ declared }) => declared.length > 1)
        .map(({ path, declared }) => ({
          rule: 'errors-outside-errors-file' as const,
          path,
          problem: `it declares ${String(declared.length)} error classes, ${listNames(declared)}, beside what uses them: a reader looks for them in a .errors.ts`,
          fix: 'move them to a <name>.errors.ts beside it',
          see: SEE_RULE,
        })),
      ...misnamed.map((path) => ({
        rule: 'error-file-misnamed' as const,
        path,
        problem: 'it ends in .error.ts, where every other file of errors ends in .errors.ts',
        fix: `rename it ${posix.basename(path).replace(MISNAMED, '.errors')}`,
        see: SEE_RULE,
      })),
    ],
    unread: [
      ...(errors.length > 0 ? [] : (['errors-outside-errors-file'] as const)),
      ...(misnamed.length > 0 || paths.some((path) => ERRORS_FILE.test(path))
        ? []
        : (['error-file-misnamed'] as const)),
    ],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkErrorFiles = (input: ErrorFilesInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/error-files',
      characteristicsByRule: ERROR_FILES_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
