/**
 * Licence file (prd.json fitness/compliance/licence/licence-file): What a package grants agrees with what it declares: a package it could publish under an open-source licence holds that licence's LICENSE file, and one that declares UNLICENSED grants nothing and cannot be published.
 */
import { posix } from 'node:path'

import { z } from 'zod'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getOpenSourceLicence } from '#/helpers/open-source-licence/open-source-licence'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const LICENCE_FILE_RULES = [
  'compliance/licence/licence-file/licence-file-missing',
  'compliance/licence/licence-file/licence-file-of-another',
  'compliance/licence/licence-file/unlicensed-package-open',
  'compliance/licence/licence-file/pending-entry-fixed',
  'compliance/licence/licence-file/no-package-read',
] as const

type LicenceFileRule = (typeof LICENCE_FILE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (licence-file.decisions.json, checklist-characteristic).
 */
export const LICENCE_FILE_CHARACTERISTICS_BY_RULE = {
  'compliance/licence/licence-file/licence-file-missing': ['compliance.licence'],
  'compliance/licence/licence-file/licence-file-of-another': ['compliance.licence'],
  'compliance/licence/licence-file/unlicensed-package-open': ['compliance.licence'],
  'compliance/licence/licence-file/pending-entry-fixed': ['compliance.licence'],
  'compliance/licence/licence-file/no-package-read': ['compliance.licence'],
} as const satisfies Record<LicenceFileRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const LICENCE_FILE_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no package.json'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface LicenceFileInput extends JudgedInput<LicenceFileRule> {
  /** The text of the LICENSE file beside a package's package.json, when there is one. */
  readonly readLicence: (folder: string) => string | undefined
}

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE =
  'packages/fitness/src/compliance/licence/licence-file/licence-file/licence-file.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'licence-file-missing': 'no package it could publish declares an open-source licence',
  'licence-file-of-another': 'no package it could publish declares an open-source licence',
  'unlicensed-package-open': 'no package declares UNLICENSED',
} as const

type ContentRule = keyof typeof NOTHING_READ

const manifestSchema = z.object({
  license: z.string().optional(),
  private: z.boolean().default(false),
  publishConfig: z.unknown().optional(),
})

type Manifest = z.infer<typeof manifestSchema>

type Finding = { readonly rule: ContentRule; readonly problem: string; readonly fix: string }

// The first line of each licence's text, for those whose text has a title
const TITLE_BY_LICENCE: Readonly<Record<string, string>> = {
  MIT: 'MIT License',
  ISC: 'ISC License',
  'Apache-2.0': 'Apache License',
  'BSD-3-Clause': 'BSD 3-Clause License',
}

const getTitle = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.replace(/^#/, '').trim())
    .find((line) => line !== '') ?? ''

// What a package open to others lacks
const findOpenFaults = (licence: string, text: string | undefined): Array<Finding> => {
  if (text === undefined)
    return [
      {
        rule: 'licence-file-missing',
        problem: `it declares ${licence} and holds no LICENSE file: whoever installs it holds no text that grants it`,
        fix: `add the ${licence} text as LICENSE beside it`,
      },
    ]
  const title = TITLE_BY_LICENCE[licence]

  return title === undefined || getTitle(text) === title
    ? []
    : [
        {
          rule: 'licence-file-of-another',
          problem: `it declares ${licence}, and its LICENSE opens "${getTitle(text)}"`,
          fix: 'write the text of the licence it declares',
        },
      ]
}

// What opens a package that grants nothing
const findClosedFaults = (manifest: Manifest, text: string | undefined): Array<Finding> => {
  const rule = 'unlicensed-package-open'

  return [
    ...(manifest.private
      ? []
      : [
          {
            rule,
            problem: 'it declares UNLICENSED and is not private: one command publishes it',
            fix: 'set "private": true',
          } as const,
        ]),
    ...(text === undefined
      ? []
      : [
          {
            rule,
            problem:
              'it declares UNLICENSED beside a LICENSE file, which grants what the declaration refuses',
            fix: 'delete the file, or declare its licence',
          } as const,
        ]),
    ...(manifest.publishConfig === undefined
      ? []
      : [
          {
            rule,
            problem:
              'it declares UNLICENSED and a publishConfig, which only a published package needs',
            fix: 'remove publishConfig',
          } as const,
        ]),
  ]
}

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { readLicence }: LicenceFileInput,
): Judgement<ContentRule> => {
  const declared = sources
    .map(({ path, text }) => ({ path, manifest: manifestSchema.parse(parseJson(text)) }))
    .filter(({ manifest }) => manifest.license !== undefined)
    .map(({ path, manifest }) => ({
      path,
      manifest,
      licence: getOpenSourceLicence(manifest.license),
      text: readLicence(posix.dirname(path)),
    }))
  const open = declared.flatMap(({ path, manifest, licence, text }) =>
    licence === undefined || manifest.private ? [] : [{ path, licence, text }],
  )
  const closed = declared.filter(({ licence }) => licence === undefined)

  return {
    breaches: [
      ...open.map(({ path, licence, text }) => ({ path, faults: findOpenFaults(licence, text) })),
      ...closed.map(({ path, manifest, text }) => ({
        path,
        faults: findClosedFaults(manifest, text),
      })),
    ].flatMap(({ path, faults }) => faults.map((fault) => ({ ...fault, path, see: SEE_RULE }))),
    unread: [
      ...(open.length > 0 ? [] : (['licence-file-missing', 'licence-file-of-another'] as const)),
      ...(closed.length > 0 ? [] : (['unlicensed-package-open'] as const)),
    ],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkLicenceFile = (input: LicenceFileInput): CheckResult =>
  judgeFiles(
    {
      name: 'compliance/licence/licence-file',
      characteristicsByRule: LICENCE_FILE_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-package-read',
        problem: 'the check read no package.json: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
