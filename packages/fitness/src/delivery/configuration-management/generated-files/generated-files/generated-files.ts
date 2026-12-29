/**
 * Generated files (prd.json fitness/delivery/configuration-management/generated-files): No file a tool writes on each run is committed: a TypeScript build record, a SQLite database.
 */
import { posix } from 'node:path'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const GENERATED_FILES_RULES = [
  'delivery/configuration-management/generated-files/generated-file-committed',
  'delivery/configuration-management/generated-files/pending-entry-fixed',
  'delivery/configuration-management/generated-files/no-file-read',
] as const

type GeneratedFilesRule = (typeof GENERATED_FILES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (generated-files.decisions.json, checklist-characteristic).
 */
export const GENERATED_FILES_CHARACTERISTICS_BY_RULE = {
  'delivery/configuration-management/generated-files/generated-file-committed': [
    'delivery.configuration-management',
  ],
  'delivery/configuration-management/generated-files/pending-entry-fixed': [
    'delivery.configuration-management',
  ],
  'delivery/configuration-management/generated-files/no-file-read': [
    'delivery.configuration-management',
  ],
} as const satisfies Record<GeneratedFilesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const GENERATED_FILES_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type GeneratedFilesInput = JudgedInput<GeneratedFilesRule>

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE =
  'packages/fitness/src/delivery/configuration-management/generated-files/generated-files/generated-files.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'generated-file-committed': 'git lists no file' } as const

type ContentRule = keyof typeof NOTHING_READ

const GENERATED = /^\.(?:tsbuildinfo|sqlite3?|sqlite-wal|sqlite-shm)$/

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => ({
  breaches: sources
    .map(({ path }) => ({ path, extension: posix.extname(path) }))
    .filter(({ extension }) => GENERATED.test(extension))
    .map(({ path, extension }) => ({
      rule: 'generated-file-committed',
      path,
      problem: 'a tool writes it on each run, and git holds it: every run changes the tree',
      fix: `add *${extension} to .gitignore, then git rm --cached it`,
      see: SEE_RULE,
    })),
  // Every file is what the rule reads: with one, it read something
  unread: [],
})

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkGeneratedFiles = (input: GeneratedFilesInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/configuration-management/generated-files',
      characteristicsByRule: GENERATED_FILES_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-file-read',
        problem: 'the check read no file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
