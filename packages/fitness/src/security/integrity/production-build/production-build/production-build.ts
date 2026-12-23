/**
 * Production build (prd.json fitness/security/integrity/production-build): A production build compiles its own files alone: nothing of src/test/, and no file its tsconfig.build.json excludes, a fake or the development wiring, which an import of a shipped file would bring back.
 */

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult } from '#/runner/check/check'
import type { ListBuildFiles } from '#/security/integrity/production-build/list-build-files/list-build-files'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PRODUCTION_BUILD_RULES = [
  'security/integrity/production-build/test-file-compiled',
  'security/integrity/production-build/excluded-file-compiled',
  'security/integrity/production-build/pending-entry-fixed',
  'security/integrity/production-build/no-tsconfig.build-read',
] as const

type ProductionBuildRule = (typeof PRODUCTION_BUILD_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (production-build.decisions.json, checklist-characteristic).
 */
export const PRODUCTION_BUILD_CHARACTERISTICS_BY_RULE = {
  'security/integrity/production-build/test-file-compiled': ['security.integrity'],
  'security/integrity/production-build/excluded-file-compiled': ['security.integrity'],
  'security/integrity/production-build/pending-entry-fixed': ['security.integrity'],
  'security/integrity/production-build/no-tsconfig.build-read': ['security.integrity'],
} as const satisfies Record<ProductionBuildRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PRODUCTION_BUILD_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no tsconfig.build.json'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface ProductionBuildInput extends JudgedInput<ProductionBuildRule> {
  /** The files a build compiles: those its configuration selects, and those an import brings. */
  readonly listBuildFiles: ListBuildFiles
}

// Where each failure sends its reader: the note that states the rule
const SEE_RULE = 'code-architecture, BACKEND APP RULES (production takes no overrides)'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'test-file-compiled': 'no tsconfig.build.json selects a file',
  'excluded-file-compiled': 'no tsconfig.build.json selects a file',
} as const

type ContentRule = keyof typeof NOTHING_READ

const CONTENT_RULES = [
  'test-file-compiled',
  'excluded-file-compiled',
] as const satisfies ReadonlyArray<ContentRule>

const TEST_FOLDER = /(?:^|\/)src\/test\//

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { listBuildFiles }: ProductionBuildInput,
): Judgement<ContentRule> => {
  const compiled = sources.flatMap(({ path: configuration }) =>
    listBuildFiles(configuration).map((file) => ({ ...file, configuration })),
  )

  return {
    breaches: [
      ...compiled
        .filter(({ path }) => TEST_FOLDER.test(path))
        .map(({ path, importedBy, configuration }) => ({
          rule: 'test-file-compiled' as const,
          path,
          problem: `${configuration} compiles it${importedBy === undefined ? '' : `, since ${importedBy} imports it`}: production ships code that replaces its adapters`,
          fix:
            importedBy === undefined
              ? `exclude src/test/ in ${configuration}`
              : `remove the import from ${importedBy}`,
          see: SEE_RULE,
        })),
      ...compiled.flatMap(({ path, importedBy, configuration }) =>
        importedBy === undefined || TEST_FOLDER.test(path)
          ? []
          : [
              {
                rule: 'excluded-file-compiled' as const,
                path,
                problem: `${configuration} excludes it and compiles it, since ${importedBy} imports it: production ships it`,
                fix: `remove the import from ${importedBy}`,
                see: SEE_RULE,
              },
            ],
      ),
    ],
    unread: compiled.length > 0 ? [] : CONTENT_RULES,
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkProductionBuild = (input: ProductionBuildInput): CheckResult =>
  judgeFiles(
    {
      name: 'security/integrity/production-build',
      characteristicsByRule: PRODUCTION_BUILD_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-tsconfig.build-read',
        problem: 'the check read no tsconfig.build.json: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
