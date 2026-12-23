/**
 * Stryker sandbox removal (prd.json fitness/delivery/verification/stryker-sandbox-removal; the
 * mutation testing with Stryker note, "Configuration" and "The sandbox"): every Stryker
 * configuration of a project resolves cleanTempDir to "always", so a run that fails removes its
 * sandbox instead of leaving it in the tree.
 */
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { isStrykerConfiguration } from '#/helpers/stryker-files/stryker-files'
import type { AtRisk, CheckResult, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const STRYKER_SANDBOX_REMOVAL_RULES = [
  'delivery/verification/stryker-sandbox-removal/sandbox-kept-on-failure',
  'delivery/verification/stryker-sandbox-removal/configuration-not-imported',
  'delivery/verification/stryker-sandbox-removal/pending-entry-fixed',
  'delivery/verification/stryker-sandbox-removal/no-file-read',
] as const

type StrykerSandboxRemovalRule = (typeof STRYKER_SANDBOX_REMOVAL_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (stryker-sandbox-removal.decisions.json, checklist-characteristic).
 */
export const STRYKER_SANDBOX_REMOVAL_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/stryker-sandbox-removal/sandbox-kept-on-failure': [
    'delivery.verification',
    'delivery.continuous-integration',
  ],
  'delivery/verification/stryker-sandbox-removal/configuration-not-imported': [
    'delivery.verification',
  ],
  'delivery/verification/stryker-sandbox-removal/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/stryker-sandbox-removal/no-file-read': ['delivery.verification'],
} as const satisfies Record<StrykerSandboxRemovalRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const STRYKER_SANDBOX_REMOVAL_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  {
    input: 'the pending list',
    emptyScenarios: ['Configurations that always remove their sandbox'],
  },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: StrykerSandboxRemovalRule; readonly path: string }

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

const SEE_SANDBOX = 'Mutation Testing with Stryker, "The sandbox"'

const SEE_CONFIGURATION = 'Mutation Testing with Stryker, "Configuration"'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

// The part of an imported configuration this check reads: its default export's cleanTempDir
const configurationModuleSchema = z.object({
  default: z.object({ cleanTempDir: z.unknown().optional() }),
})

// What a configuration resolves cleanTempDir to, read as Stryker reads it: the default export of
// the imported module, a parent it spreads applied, never its text (the Stryker note,
// "Configuration": a check of a Stryker setting imports the config)
const importCleanTempDir = async (root: string, path: string): Promise<unknown> => {
  const url = pathToFileURL(join(root, path)).href
  // A JSON module takes its import attribute; a JavaScript one takes none
  const module: unknown = path.endsWith('.json')
    ? await import(url, { with: { type: 'json' } })
    : await import(url)

  return configurationModuleSchema.safeParse(module).data?.default.cleanTempDir
}

// A configuration once imported: what it resolves cleanTempDir to, or the import's error
type ImportedConfiguration =
  | { readonly _tag: 'Resolved'; readonly path: string; readonly cleanTempDir: unknown }
  | { readonly _tag: 'NotImported'; readonly path: string; readonly error: string }

// A configuration Stryker itself cannot read is reported, never thrown: a check refuses by
// returning failures (src/runner/check/check.ts)
const importConfiguration = async (root: string, path: string): Promise<ImportedConfiguration> => {
  try {
    return { _tag: 'Resolved', path, cleanTempDir: await importCleanTempDir(root, path) }
  } catch (error) {
    return { _tag: 'NotImported', path, error: String(error) }
  }
}

// The value a failure names, Stryker's own default when the configuration sets none
const describeValue = (value: unknown): string =>
  value === undefined ? "unset (Stryker's default, true)" : JSON.stringify(value)

// The failures of one configuration: none when it resolves cleanTempDir to "always"
const getFailures = (configuration: ImportedConfiguration): Array<Failure> => {
  if (configuration._tag === 'NotImported')
    return [
      createRuleFailure(STRYKER_SANDBOX_REMOVAL_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-sandbox-removal/configuration-not-imported',
        path: configuration.path,
        problem: `it could not be imported, so its cleanTempDir is unknown: ${configuration.error}`,
        see: SEE_CONFIGURATION,
      }),
    ]

  if (configuration.cleanTempDir === 'always') return []

  return [
    createRuleFailure(STRYKER_SANDBOX_REMOVAL_CHARACTERISTICS_BY_RULE, {
      rule: 'delivery/verification/stryker-sandbox-removal/sandbox-kept-on-failure',
      path: configuration.path,
      problem: `its cleanTempDir is ${describeValue(configuration.cleanTempDir)}, not "always": a run that fails keeps its sandbox`,
      fix: 'set "cleanTempDir": "always" in it, or in the parent configuration it spreads',
      see: SEE_SANDBOX,
    }),
  ]
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (failure: Failure, entry: PendingEntry): boolean =>
  failure.rule === entry.rule && failure.path === entry.path

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root, inside a git work tree.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 */
export const checkStrykerSandboxRemoval = async (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  scope?: ReadonlyArray<string>,
): Promise<CheckResult> => {
  const files = listFilesOnDisk(root)

  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createRuleFailure(STRYKER_SANDBOX_REMOVAL_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/stryker-sandbox-removal/no-file-read',
          path: '.',
          problem: 'the check read no file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }

  // A scoped run imports the configurations under its folders alone
  const configurations = files
    .filter(isStrykerConfiguration)
    .filter((path) => isInScope(scope, path))
  const imported = await Promise.all(
    configurations.map(async (path) => importConfiguration(root, path)),
  )
  const failures = imported.flatMap(getFailures)
  // A listed failure is skipped; an entry that matches no failure no longer needs the list
  const unlisted = failures.filter((failure) => !pending.some((entry) => isListed(failure, entry)))
  const fixed = pending
    .filter((entry) => !failures.some((failure) => isListed(failure, entry)))
    .map(({ path }) =>
      createRuleFailure(STRYKER_SANDBOX_REMOVAL_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-sandbox-removal/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    )

  return {
    failures: [...unlisted, ...fixed],
    // A rule that read nothing leaves a notice, never a failure: a project with no Stryker
    // configuration runs no mutation test
    notices:
      configurations.length === 0
        ? [
            {
              rule: 'delivery/verification/stryker-sandbox-removal/sandbox-kept-on-failure',
              path: '.',
              message: 'the rule read nothing: no Stryker configuration',
            },
          ]
        : [],
  }
}
