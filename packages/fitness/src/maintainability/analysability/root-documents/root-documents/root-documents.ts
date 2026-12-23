/**
 * Root documents (prd.json fitness/maintainability/analysability/root-documents): plan.md, handoff.md and AGENTS.md sit at the project's root, never in docs/, where a session that starts does not look.
 */
import { posix } from 'node:path'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ROOT_DOCUMENTS_RULES = [
  'maintainability/analysability/root-documents/document-in-docs',
  'maintainability/analysability/root-documents/pending-entry-fixed',
  'maintainability/analysability/root-documents/no-project-document-read',
] as const

type RootDocumentsRule = (typeof ROOT_DOCUMENTS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (root-documents.decisions.json, checklist-characteristic).
 */
export const ROOT_DOCUMENTS_CHARACTERISTICS_BY_RULE = {
  'maintainability/analysability/root-documents/document-in-docs': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/root-documents/pending-entry-fixed': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/root-documents/no-project-document-read': [
    'maintainability.analysability',
  ],
} as const satisfies Record<RootDocumentsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ROOT_DOCUMENTS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no project document'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type RootDocumentsInput = JudgedInput<RootDocumentsRule>

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE =
  'rules/documentation.md, plan.md, handoff.md and AGENTS.md; edec check-repository.ts, plan-and-handoff'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'document-in-docs': 'the project holds no plan.md, handoff.md or AGENTS.md',
} as const

type ContentRule = keyof typeof NOTHING_READ

const DOCUMENTS: ReadonlySet<string> = new Set(['plan.md', 'handoff.md', 'AGENTS.md'])

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const documents = sources
    .map(({ path }) => path)
    .filter((path) => DOCUMENTS.has(posix.basename(path)))

  return {
    breaches: documents
      .filter((path) => posix.basename(posix.dirname(path)) === 'docs')
      .map((path) => ({ path, home: posix.join(posix.dirname(path), '..', posix.basename(path)) }))
      .map(({ path, home }) => ({
        rule: 'document-in-docs',
        path,
        problem: 'it sits in docs/, where a session that starts does not look',
        fix: documents.includes(home)
          ? `merge it into ${home}, then delete it`
          : `move it to ${home}`,
        see: SEE_RULE,
      })),
    unread: documents.length > 0 ? [] : ['document-in-docs'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkRootDocuments = (input: RootDocumentsInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/analysability/root-documents',
      characteristicsByRule: ROOT_DOCUMENTS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-project-document-read',
        problem: 'the check read no project document: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
