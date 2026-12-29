/**
 * Fault fixes (prd.json fitness/interaction-capability/user-assistance/fault-fixes; the CLI design
 * note, §4): every fault a package's recorded command line names carries its known fix, or where to
 * look when none is known, so an agent that meets a refusal acts on it without parsing a sentence.
 */
import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { readCommandLines, stopUnrecorded } from '#/helpers/read-command-lines/read-command-lines'
import type { AtRisk, CheckResult, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const FAULT_FIXES_RULES = [
  'interaction-capability/user-assistance/fault-fixes/fault-without-fix',
  'interaction-capability/user-assistance/fault-fixes/faults-not-recorded',
  'interaction-capability/user-assistance/fault-fixes/pending-entry-fixed',
  'interaction-capability/user-assistance/fault-fixes/no-file-read',
] as const

type FaultFixesRule = (typeof FAULT_FIXES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (fault-fixes.decisions.json, checklist-characteristic).
 */
export const FAULT_FIXES_CHARACTERISTICS_BY_RULE = {
  'interaction-capability/user-assistance/fault-fixes/fault-without-fix': [
    'interaction-capability.user-assistance',
  ],
  'interaction-capability/user-assistance/fault-fixes/faults-not-recorded': [
    'interaction-capability.user-assistance',
  ],
  'interaction-capability/user-assistance/fault-fixes/pending-entry-fixed': [
    'interaction-capability.user-assistance',
  ],
  'interaction-capability/user-assistance/fault-fixes/no-file-read': [
    'interaction-capability.user-assistance',
  ],
} as const satisfies Record<FaultFixesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const FAULT_FIXES_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  { input: 'the pending list', emptyScenarios: ['Faults that each name a fix or where to look'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: FaultFixesRule; readonly path: string }

// Where each failure sends its reader: the note's section that states the rule
const SEE_FIXES = 'Designing CLIs for Agents, Not Humans, §4, Every fault names its known fix'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

// The rules that read a recorded command line
const COMMAND_LINE_RULES = [
  'interaction-capability/user-assistance/fault-fixes/faults-not-recorded',
  'interaction-capability/user-assistance/fault-fixes/fault-without-fix',
] as const satisfies ReadonlyArray<FaultFixesRule>

// A fix or a place to look is told by its text: an empty one tells the agent nothing
const isText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== ''

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root, inside a git work tree.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @param packages - The packages the run gives it, overrides applied; without it, those with a bin.
 */
export const checkFaultFixes = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  packages?: ReadonlyArray<string>,
): CheckResult => {
  const files = listFilesOnDisk(root)

  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createRuleFailure(FAULT_FIXES_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/user-assistance/fault-fixes/no-file-read',
          path: '.',
          problem: 'the check read no file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }

  const commandLines = readCommandLines(root, files, packages)
  const failures = commandLines.flatMap(({ path, commandLine }): Array<Failure> => {
    // A command line its contract does not record is command grammar's to report, once
    if (commandLine === undefined) return []

    if (commandLine.faults === undefined || Object.keys(commandLine.faults).length === 0)
      return [
        createRuleFailure(FAULT_FIXES_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/user-assistance/fault-fixes/faults-not-recorded',
          path,
          problem:
            'the command line records no fault, though every command line refuses at least a wrong command',
          fix: "record each fault in the contract's commandLine.faults, its code with its problem and its fix or see, then run pnpm contract:record",
          see: SEE_FIXES,
        }),
      ]

    return Object.entries(commandLine.faults)
      .filter(([, fault]) => !isText(fault.fix) && !isText(fault.see))
      .map(([code]) =>
        createRuleFailure(FAULT_FIXES_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/user-assistance/fault-fixes/fault-without-fix',
          path,
          problem: `the fault ${code} names no fix and no place to look: an agent meeting it knows only what is wrong`,
          fix: 'give the fault its fix, the one exact step when one is known, or its see, where to look',
          see: SEE_FIXES,
        }),
      )
  })

  // A rule that read nothing leaves a notice: a command line whose faults are an empty object
  const notices = commandLines
    .filter(
      ({ commandLine }) =>
        commandLine?.faults !== undefined && Object.keys(commandLine.faults).length === 0,
    )
    .map(({ path }) => ({
      rule: 'interaction-capability/user-assistance/fault-fixes/fault-without-fix',
      path,
      message: 'the rule read nothing: the command line records no fault',
    }))

  const applied = applyPendingList(
    failures,
    pending,
    (path) =>
      createRuleFailure(FAULT_FIXES_CHARACTERISTICS_BY_RULE, {
        rule: 'interaction-capability/user-assistance/fault-fixes/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    [
      ...stopUnrecorded(commandLines, COMMAND_LINE_RULES),
      // A contract that holds no faults gives the fixes nothing to be read in
      ...failures
        .filter(
          ({ rule, path }) =>
            rule === 'interaction-capability/user-assistance/fault-fixes/faults-not-recorded' &&
            !notices.some((notice) => notice.path === path),
        )
        .map((by) => ({
          rule: 'interaction-capability/user-assistance/fault-fixes/fault-without-fix',
          path: by.path,
          by,
        })),
    ],
  )

  return { failures: applied.failures, notices: [...applied.notices, ...notices] }
}
