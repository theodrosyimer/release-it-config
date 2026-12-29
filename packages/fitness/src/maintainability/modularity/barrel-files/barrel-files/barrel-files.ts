/**
 * Barrel files (prd.json fitness/maintainability/modularity/barrel-files): no file of a package but its
 * entry gives another module's names again, so each import says which module it depends on.
 */
import { posix } from 'node:path'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listLoadedModules } from '#/helpers/list-loaded-modules/list-loaded-modules'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const BARREL_FILES_RULES = [
  'maintainability/modularity/barrel-files/barrel-file',
  'maintainability/modularity/barrel-files/re-export',
  'maintainability/modularity/barrel-files/members-src-empty',
  'maintainability/modularity/barrel-files/pending-entry-fixed',
] as const

type BarrelFilesRule = (typeof BARREL_FILES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (barrel-files.decisions.json, checklist-characteristic).
 */
export const BARREL_FILES_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/barrel-files/barrel-file': ['maintainability.modularity'],
  'maintainability/modularity/barrel-files/re-export': ['maintainability.modularity'],
  'maintainability/modularity/barrel-files/members-src-empty': ['maintainability.modularity'],
  'maintainability/modularity/barrel-files/pending-entry-fixed': ['maintainability.modularity'],
} as const satisfies Record<BarrelFilesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const BARREL_FILES_INPUTS = [
  { input: "the packages' src/", emptyScenarios: ['Members whose src/ holds no file'] },
  { input: 'the pending list', emptyScenarios: ['The entry of a package'] },
] as const

export interface BarrelFilesInput extends JudgedInput<BarrelFilesRule> {
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the rule the owner states
const SEE_RULE = 'CLAUDE.md, "No barrel files"'

// Both rules read every file they are given, so none leaves a notice
const NOTHING_READ = { 'barrel-file': '', 're-export': '' } as const

type ContentRule = keyof typeof NOTHING_READ

// A file named to stand for its folder
const BARREL = /^(?:index(?:\.(?:tsx?|js|mjs|mts|cts)|\.test\.ts)|public-api\.ts)$/

const judge = (
  files: ReadonlyArray<JudgedFile>,
  { packages }: BarrelFilesInput,
): Judgement<ContentRule> => {
  // What a package gives its consumers goes through its entry
  const entries = packages.map(({ path }) => posix.join(path, 'src/index.ts'))
  const sources = files.filter(({ path }) => !entries.includes(path))

  return {
    breaches: [
      ...sources
        .filter(({ path }) => BARREL.test(posix.basename(path)))
        .map(({ path }) => ({
          rule: 'barrel-file' as const,
          path,
          problem: 'it is a barrel file',
          fix: 'import each module by its own path, and delete this file',
          see: SEE_RULE,
        })),
      ...sources.flatMap(({ path, text }) =>
        listLoadedModules(path, text)
          .filter(({ isReexport }) => isReexport)
          .map(({ specifier }) => ({
            rule: 're-export' as const,
            path,
            problem: `it re-exports from '${specifier}'`,
            fix: `import it from '${specifier}' where it is used`,
            see: SEE_RULE,
          })),
      ),
    ],
    unread: [],
  }
}

/** The check as the runner runs it: its failures. */
export const checkBarrelFiles = (input: BarrelFilesInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/barrel-files',
      characteristicsByRule: BARREL_FILES_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'members-src-empty',
        problem: "the members' src/ folders hold no file: the file rules read nothing",
      },
    },
    input,
    judge,
  )
