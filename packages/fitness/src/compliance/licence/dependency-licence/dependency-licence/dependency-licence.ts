/**
 * Dependency licence (prd.json fitness/compliance/licence/dependency-licence): Every package shipped with the code declares a licence: one that declares none grants no right to use it.
 */
import { posix } from 'node:path'

import { z } from 'zod'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type { ReadInstalledManifest } from '#/helpers/read-installed-manifest/read-installed-manifest'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const DEPENDENCY_LICENCE_RULES = [
  'compliance/licence/dependency-licence/no-licence-declared',
  'compliance/licence/dependency-licence/pending-entry-fixed',
  'compliance/licence/dependency-licence/no-package-read',
] as const

type DependencyLicenceRule = (typeof DEPENDENCY_LICENCE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (dependency-licence.decisions.json, checklist-characteristic).
 */
export const DEPENDENCY_LICENCE_CHARACTERISTICS_BY_RULE = {
  'compliance/licence/dependency-licence/no-licence-declared': ['compliance.licence'],
  'compliance/licence/dependency-licence/pending-entry-fixed': ['compliance.licence'],
  'compliance/licence/dependency-licence/no-package-read': ['compliance.licence'],
} as const satisfies Record<DependencyLicenceRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const DEPENDENCY_LICENCE_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no package.json'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface DependencyLicenceInput extends JudgedInput<DependencyLicenceRule> {
  /** An installed package's package.json, as a file of the project resolves it. */
  readonly readManifest: ReadInstalledManifest
}

// Where each failure sends its reader: the note that states the rule
const SEE_RULE =
  'packages/fitness/src/compliance/licence/dependency-licence/dependency-licence/dependency-licence.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'no-licence-declared': 'no package.json ships an installed package from outside the workspace',
} as const

type ContentRule = keyof typeof NOTHING_READ

const manifestSchema = z.object({ dependencies: z.record(z.string(), z.string()).default({}) })

// An installed package's own words on its licence: `license`, or the older `licenses` list
const installedSchema = z.object({
  version: z.string().default('at an unknown version'),
  license: z.unknown().optional(),
  licenses: z.unknown().optional(),
})

const holdsSomething = (value: unknown): boolean =>
  value !== undefined &&
  value !== null &&
  value !== '' &&
  !(Array.isArray(value) && value.length === 0)

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { readManifest }: DependencyLicenceInput,
): Judgement<ContentRule> => {
  const shipped = sources.flatMap(({ path, text }) =>
    Object.entries(manifestSchema.parse(parseJson(text)).dependencies)
      // The workspace's own packages are the project's to license, and a link is one of them
      .filter(([, range]) => !/^(?:workspace|link|file):/.test(range))
      .flatMap(([name]) => {
        // A package not installed ships nothing: pnpm install says what is missing
        const installed = installedSchema.safeParse(readManifest(path, name)).data

        return installed === undefined ? [] : [{ path, name, installed }]
      }),
  )

  return {
    breaches: shipped
      .filter(
        ({ installed }) =>
          !holdsSomething(installed.license) && !holdsSomething(installed.licenses),
      )
      .map(({ path, name, installed: { version } }) => ({
        rule: 'no-licence-declared',
        // The package's own file, so the list holds one entry per package and hides no other
        path: posix.join(posix.dirname(path), 'node_modules', name, 'package.json'),
        problem: `${name} ${version}, which ${path} ships, declares no licence: nothing says you may use it`,
        fix: `read the licence in ${name}'s repository; if it has one, ask its author to declare it and list this failure as pending, else replace the package`,
        see: SEE_RULE,
      })),
    unread: shipped.length > 0 ? [] : ['no-licence-declared'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkDependencyLicence = (input: DependencyLicenceInput): CheckResult =>
  judgeFiles(
    {
      name: 'compliance/licence/dependency-licence',
      characteristicsByRule: DEPENDENCY_LICENCE_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-package-read',
        problem: 'the check read no package.json: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
