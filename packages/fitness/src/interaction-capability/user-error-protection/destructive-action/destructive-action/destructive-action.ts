/**
 * Destructive action (prd.json fitness/interaction-capability/user-error-protection/destructive-action;
 * the CLI design note, §5): a command line that can replace or remove a project's files declares
 * its refusal, the destructive-action fault, its flag, --allow-destructive <path>, and the two
 * scenarios that prove them, so no command destroys what it did not write without the owner's word.
 * It reads declarations only: the package's own tests prove that the command refuses.
 */
import { z } from 'zod'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import type { StoppedRule } from '#/helpers/apply-pending-list/apply-pending-list'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type {
  CommandLine,
  CommandLinePackage,
} from '#/helpers/read-command-lines/read-command-lines'
import { readCommandLines, stopUnrecorded } from '#/helpers/read-command-lines/read-command-lines'
import type { AtRisk, CheckResult, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const DESTRUCTIVE_ACTION_RULES = [
  'interaction-capability/user-error-protection/destructive-action/writes-not-declared',
  'interaction-capability/user-error-protection/destructive-action/refusal-not-declared',
  'interaction-capability/user-error-protection/destructive-action/flag-not-declared',
  'interaction-capability/user-error-protection/destructive-action/scenario-missing',
  'interaction-capability/user-error-protection/destructive-action/proven-by-its-tests',
  'interaction-capability/user-error-protection/destructive-action/pending-entry-fixed',
  'interaction-capability/user-error-protection/destructive-action/no-file-read',
] as const

type DestructiveActionRule = (typeof DESTRUCTIVE_ACTION_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (destructive-action.decisions.json, checklist-characteristic).
 */
export const DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE = {
  'interaction-capability/user-error-protection/destructive-action/writes-not-declared': [
    'interaction-capability.user-error-protection',
  ],
  'interaction-capability/user-error-protection/destructive-action/refusal-not-declared': [
    'interaction-capability.user-error-protection',
    'interaction-capability.user-assistance',
  ],
  'interaction-capability/user-error-protection/destructive-action/flag-not-declared': [
    'interaction-capability.user-error-protection',
  ],
  'interaction-capability/user-error-protection/destructive-action/scenario-missing': [
    'interaction-capability.user-error-protection',
    'requirements.traceability',
  ],
  'interaction-capability/user-error-protection/destructive-action/proven-by-its-tests': [
    'interaction-capability.user-error-protection',
  ],
  'interaction-capability/user-error-protection/destructive-action/pending-entry-fixed': [
    'interaction-capability.user-error-protection',
  ],
  'interaction-capability/user-error-protection/destructive-action/no-file-read': [
    'interaction-capability.user-error-protection',
  ],
} as const satisfies Record<DestructiveActionRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const DESTRUCTIVE_ACTION_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  {
    input: 'the pending list',
    emptyScenarios: ['A command line that refuses a destructive action'],
  },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: DestructiveActionRule; readonly path: string }

// Where each failure sends its reader: the note's section that states the rule
const SEE_DESTRUCTIVE =
  'Designing CLIs for Agents, Not Humans, §5, Never overwrite what the command did not write'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

// The rules that read the commands that write project files
const PROJECT_FILES_RULES = [
  'interaction-capability/user-error-protection/destructive-action/refusal-not-declared',
  'interaction-capability/user-error-protection/destructive-action/flag-not-declared',
  'interaction-capability/user-error-protection/destructive-action/scenario-missing',
] as const satisfies ReadonlyArray<DestructiveActionRule>

// The rules that read a recorded command line
const COMMAND_LINE_RULES = [
  'interaction-capability/user-error-protection/destructive-action/writes-not-declared',
  ...PROJECT_FILES_RULES,
] as const satisfies ReadonlyArray<DestructiveActionRule>

// What a command may say it writes: nothing, or a project's files
const WRITES: ReadonlySet<unknown> = new Set(['nothing', 'project-files'])

// The part of a scenario this check reads: its when and its one result
const scenarioSchema = z.object({ when: z.string().optional(), then: z.unknown() })

type Scenario = z.infer<typeof scenarioSchema>

// A chapter holds its slices and sub-chapters, each a chapter: the getter is the form Zod requires
// of a recursive schema
const chapterSchema = z.object({
  slices: z.array(z.object({ acceptanceCriteria: z.array(scenarioSchema) })).default([]),
  get subChapters() {
    return z.array(chapterSchema).optional()
  },
})

type Chapter = z.infer<typeof chapterSchema>

const specificationSchema = z.object({ chapters: z.array(chapterSchema).default([]) })

// The scenarios of a chapter and its sub-chapters
const listChapterScenarios = (chapter: Chapter): Array<Scenario> => [
  ...chapter.slices.flatMap(({ acceptanceCriteria }) => acceptanceCriteria),
  ...(chapter.subChapters ?? []).flatMap(listChapterScenarios),
]

// The scenarios of a prd.json's text; none when it is no prd.json this check can read
const readScenarios = (text: string): Array<Scenario> =>
  (specificationSchema.safeParse(parseJson(text)).data?.chapters ?? []).flatMap(
    listChapterScenarios,
  )

// The failures of a command line that writes project files, about its refusal, its flag and the
// scenarios that prove them
const getProjectFilesFailures = (
  { path, specifications }: CommandLinePackage,
  commandLine: CommandLine,
): Array<Failure> => {
  const refusal =
    commandLine.faults?.['destructive-action'] === undefined
      ? [
          createRuleFailure(DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE, {
            rule: 'interaction-capability/user-error-protection/destructive-action/refusal-not-declared',
            path,
            problem:
              'the command line writes project files and declares no destructive-action fault: it may replace or remove what the project wrote without asking',
            fix: 'refuse a destructive action with the fault destructive-action, naming each path, and record it in commandLine.faults',
            see: SEE_DESTRUCTIVE,
          }),
        ]
      : []
  const flag =
    commandLine.options['allow-destructive'] === undefined
      ? [
          createRuleFailure(DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE, {
            rule: 'interaction-capability/user-error-protection/destructive-action/flag-not-declared',
            path,
            problem:
              'the command line writes project files and takes no --allow-destructive <path>: the owner cannot allow one path at a time',
            fix: 'take --allow-destructive <path>, once per path a refusal named, and record it in commandLine.options',
            see: SEE_DESTRUCTIVE,
          }),
        ]
      : []
  const scenarios = specifications.flatMap(readScenarios)
  const missing = [
    ...(scenarios.some(({ then }) => JSON.stringify(then).includes('destructive-action'))
      ? []
      : [
          'no scenario of its prd.json returns destructive-action: nothing proves the command refuses',
        ]),
    ...(scenarios.some(({ when }) => when?.includes('--allow-destructive') === true)
      ? []
      : [
          "no scenario of its prd.json runs the command with --allow-destructive: nothing proves the owner's word lets it go ahead",
        ]),
  ].map((problem) =>
    createRuleFailure(DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE, {
      rule: 'interaction-capability/user-error-protection/destructive-action/scenario-missing',
      path,
      problem,
      fix: 'add the scenario to the slice of the command that writes project files',
      see: SEE_DESTRUCTIVE,
    }),
  )

  return [...refusal, ...flag, ...missing]
}

// What one package's command line reports: its failures, its notices, and the rules a failure stopped
type PackageResult = CheckResult & { readonly stopped?: ReadonlyArray<StoppedRule> }

const checkPackage = (commandLinePackage: CommandLinePackage): PackageResult => {
  const { path, commandLine } = commandLinePackage

  // A command line its contract does not record is command grammar's to report, once
  if (commandLine === undefined) return { failures: [], notices: [] }

  const commands = Object.entries(commandLine.commands)
  const undeclared = commands
    .filter(([, command]) => !WRITES.has(command.writes))
    .map(([command]) =>
      createRuleFailure(DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE, {
        rule: 'interaction-capability/user-error-protection/destructive-action/writes-not-declared',
        path,
        problem: `the command ${command} does not say what it writes, nothing or project-files: no one can tell whether it may destroy a project's files`,
        fix: "set the command's writes to nothing or project-files, then run pnpm contract:record",
        see: SEE_DESTRUCTIVE,
      }),
    )

  const [firstUndeclared] = undeclared
  const isProjectFilesWritten = commands.some(([, command]) => command.writes === 'project-files')

  // A command that does not say what it writes may write project files
  if (!isProjectFilesWritten && firstUndeclared !== undefined)
    return {
      failures: undeclared,
      notices: [],
      stopped: PROJECT_FILES_RULES.map((rule) => ({ rule, path, by: firstUndeclared })),
    }

  // A rule that read nothing leaves a notice: a command line none of whose commands writes
  // project files gives the three rules about them nothing to read
  if (!isProjectFilesWritten)
    return {
      failures: undeclared,
      notices: [
        ...(commands.length === 0
          ? [
              {
                rule: 'interaction-capability/user-error-protection/destructive-action/writes-not-declared',
                path,
                message: 'the rule read nothing: the command line records no command',
              },
            ]
          : []),
        ...PROJECT_FILES_RULES.map((rule) => ({
          rule,
          path,
          message: 'the rule read nothing: no command writes project files',
        })),
      ],
    }

  const projectFilesFailures = getProjectFilesFailures(commandLinePackage, commandLine)

  // Every declaration holds: what this check cannot read, it says so
  if (projectFilesFailures.length === 0)
    return {
      failures: undeclared,
      notices: [
        {
          rule: 'interaction-capability/user-error-protection/destructive-action/proven-by-its-tests',
          path,
          message:
            "the command line declares its refusal, its flag and their scenarios; this check reads declarations only: only the package's own tests, run on those scenarios, prove that it refuses",
        },
      ],
    }

  return { failures: [...undeclared, ...projectFilesFailures], notices: [] }
}

/**
 * The check as the runner runs it: its failures, and its notices.
 *
 * @param root - The project's root, inside a git work tree.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @param packages - The packages the run gives it, overrides applied; without it, those with a bin.
 */
export const checkDestructiveAction = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  packages?: ReadonlyArray<string>,
): CheckResult => {
  const files = listFilesOnDisk(root)

  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createRuleFailure(DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/user-error-protection/destructive-action/no-file-read',
          path: '.',
          problem: 'the check read no file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }

  const commandLines = readCommandLines(root, files, packages)
  const results = commandLines.map(checkPackage)
  const applied = applyPendingList(
    results.flatMap(({ failures }) => failures),
    pending,
    (path) =>
      createRuleFailure(DESTRUCTIVE_ACTION_CHARACTERISTICS_BY_RULE, {
        rule: 'interaction-capability/user-error-protection/destructive-action/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    [
      ...stopUnrecorded(commandLines, COMMAND_LINE_RULES),
      ...results.flatMap(({ stopped = [] }) => stopped),
    ],
  )

  return {
    failures: applied.failures,
    notices: [...applied.notices, ...results.flatMap(({ notices }) => notices)],
  }
}
