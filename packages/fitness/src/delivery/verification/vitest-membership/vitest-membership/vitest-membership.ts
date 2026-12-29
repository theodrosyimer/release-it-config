/**
 * Vitest membership (prd.json fitness/delivery/verification/vitest-membership): Every test file runs in exactly one Vitest project: one no project includes passes by never running, and one two include runs twice under two setups.
 */
import { dirname } from 'node:path'

import type { MembershipAnswer } from '#/delivery/verification/vitest-membership/ask-vitest/ask-vitest'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const VITEST_MEMBERSHIP_RULES = [
  'delivery/verification/vitest-membership/test-in-no-project',
  'delivery/verification/vitest-membership/test-in-several-projects',
  'delivery/verification/vitest-membership/pending-entry-fixed',
  'delivery/verification/vitest-membership/no-source-file-read',
] as const

type VitestMembershipRule = (typeof VITEST_MEMBERSHIP_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (vitest-membership.decisions.json, checklist-characteristic).
 */
export const VITEST_MEMBERSHIP_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/vitest-membership/test-in-no-project': ['delivery.verification'],
  'delivery/verification/vitest-membership/test-in-several-projects': ['delivery.verification'],
  'delivery/verification/vitest-membership/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/vitest-membership/no-source-file-read': ['delivery.verification'],
} as const satisfies Record<VitestMembershipRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const VITEST_MEMBERSHIP_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface VitestMembershipInput extends JudgedInput<VitestMembershipRule> {
  /** What the project's own Vitest resolves. */
  readonly answer: MembershipAnswer
}

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE =
  'packages/fitness/src/delivery/verification/vitest-membership/vitest-membership/vitest-membership.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'test-in-no-project': 'no source is a test Vitest could run',
  'test-in-several-projects': 'no source is a test Vitest could run',
} as const

type ContentRule = keyof typeof NOTHING_READ

const CONTENT_RULES = [
  'test-in-no-project',
  'test-in-several-projects',
] as const satisfies ReadonlyArray<ContentRule>

const TEST = /\.test\.tsx?$/
const LIST = new Intl.ListFormat('en-GB', { type: 'conjunction' })

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { answer }: VitestMembershipInput,
): Judgement<ContentRule> => {
  // Those a configuration a script names runs, when no vitest.config.ts lists it
  const aside = new Set(answer.aside.flatMap(({ testFiles }) => testFiles))
  // Nothing says which tests run under a configuration Vitest cannot load
  const unread = answer.unloaded.map((configuration) => dirname(configuration))
  // Nor whether one a script names runs a test no other project does
  const unreadAside = answer.asideUnloaded.map((configuration) => dirname(configuration))
  const isUnreadAside = (path: string): boolean =>
    unreadAside.length > 0 && isInScope(unreadAside, path)
  const tests = sources
    .map(({ path }) => path)
    .filter((path) => TEST.test(path) && (unread.length === 0 || !isInScope(unread, path)))
    .map((path) => ({
      path,
      projects: answer.projects.filter(({ testFiles }) => testFiles.includes(path)),
    }))

  return {
    breaches: [
      ...tests
        .filter(
          ({ path, projects }) => projects.length === 0 && !aside.has(path) && !isUnreadAside(path),
        )
        .map(({ path }) => ({
          rule: 'test-in-no-project' as const,
          path,
          problem: 'no Vitest project includes it: it never runs, and nothing says so',
          fix: "name it as its level's project includes it, or add it to a project's include",
          see: SEE_RULE,
        })),
      ...tests
        .filter(({ projects }) => projects.length > 1)
        .map(({ path, projects }) => ({
          rule: 'test-in-several-projects' as const,
          path,
          problem: `${String(projects.length)} Vitest projects include it, of ${LIST.format(projects.map(({ configuration }) => configuration))}: it runs once in each, under a different setup`,
          fix: "exclude it from all but its own level's project",
          see: SEE_RULE,
        })),
    ],
    // Where Vitest loads no configuration, the rules did not run, which is not a project with no test
    unread: tests.length > 0 || answer.unloaded.length > 0 ? [] : CONTENT_RULES,
    stopped: [
      ...answer.unloaded.flatMap((path) => CONTENT_RULES.map((rule) => ({ rule, path }))),
      ...answer.asideUnloaded.map((path) => ({ rule: 'test-in-no-project' as const, path })),
    ].map(({ rule, path }) => ({ rule, path, by: { path, problem: 'Vitest cannot load it' } })),
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkVitestMembership = (input: VitestMembershipInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/vitest-membership',
      characteristicsByRule: VITEST_MEMBERSHIP_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
