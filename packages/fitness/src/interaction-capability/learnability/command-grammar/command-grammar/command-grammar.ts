/**
 * Command grammar (prd.json fitness/interaction-capability/learnability/command-grammar; the CLI
 * design note, §3): every command a package's recorded command line names is the program, then a
 * noun, then a verb, so an agent guesses any command without reading anything.
 */
import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { readCommandLines } from '#/helpers/read-command-lines/read-command-lines'
import type { AtRisk, CheckResult, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const COMMAND_GRAMMAR_RULES = [
  'interaction-capability/learnability/command-grammar/command-not-noun-verb',
  'interaction-capability/learnability/command-grammar/command-line-not-recorded',
  'interaction-capability/learnability/command-grammar/pending-entry-fixed',
  'interaction-capability/learnability/command-grammar/no-file-read',
] as const

type CommandGrammarRule = (typeof COMMAND_GRAMMAR_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (command-grammar.decisions.json, checklist-characteristic).
 */
export const COMMAND_GRAMMAR_CHARACTERISTICS_BY_RULE = {
  'interaction-capability/learnability/command-grammar/command-not-noun-verb': [
    'interaction-capability.learnability',
  ],
  'interaction-capability/learnability/command-grammar/command-line-not-recorded': [
    'interaction-capability.learnability',
    'maintainability.modularity',
  ],
  'interaction-capability/learnability/command-grammar/pending-entry-fixed': [
    'interaction-capability.learnability',
  ],
  'interaction-capability/learnability/command-grammar/no-file-read': [
    'interaction-capability.learnability',
  ],
} as const satisfies Record<CommandGrammarRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const COMMAND_GRAMMAR_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  {
    input: 'the pending list',
    emptyScenarios: ['Command lines whose commands are a noun and a verb'],
  },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: CommandGrammarRule; readonly path: string }

// Where each failure sends its reader: the note's section that states the rule
const SEE_GRAMMAR =
  'Designing CLIs for Agents, Not Humans, §3, Command grammar: program, noun, verb'

const SEE_RECORD = "A package's contract and its reference, The contract is recorded"

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

// A noun then a verb, each one lowercase word, kebab-case when it must hold two (the note, §3:
// test-plan compile)
const WORD = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*'

const NOUN_VERB = new RegExp(`^${WORD} ${WORD}$`)

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root, inside a git work tree.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @param packages - The packages the run gives it, overrides applied; without it, those with a bin.
 */
export const checkCommandGrammar = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  packages?: ReadonlyArray<string>,
): CheckResult => {
  const files = listFilesOnDisk(root)

  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createRuleFailure(COMMAND_GRAMMAR_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/learnability/command-grammar/no-file-read',
          path: '.',
          problem: 'the check read no file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }

  const commandLines = readCommandLines(root, files, packages)
  const failures = commandLines.flatMap(({ path, commandLine }): Array<Failure> => {
    if (commandLine === undefined)
      return [
        createRuleFailure(COMMAND_GRAMMAR_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/learnability/command-grammar/command-line-not-recorded',
          path,
          problem:
            'the package ships a command line its recorded contract does not describe: no agent can learn its commands',
          fix: "record the command line in the contract's commandLine, then run pnpm contract:record",
          see: SEE_RECORD,
        }),
      ]

    return Object.keys(commandLine.commands)
      .filter((command) => !NOUN_VERB.test(command))
      .map((command) =>
        createRuleFailure(COMMAND_GRAMMAR_CHARACTERISTICS_BY_RULE, {
          rule: 'interaction-capability/learnability/command-grammar/command-not-noun-verb',
          path,
          problem: `the command ${command} is not a noun then a verb, each one lowercase word: an agent cannot guess it`,
          see: SEE_GRAMMAR,
        }),
      )
  })

  // A rule that read nothing leaves a notice, never a failure: a command line with no command
  const notices = commandLines
    .filter(
      ({ commandLine }) =>
        commandLine !== undefined && Object.keys(commandLine.commands).length === 0,
    )
    .map(({ path }) => ({
      rule: 'interaction-capability/learnability/command-grammar/command-not-noun-verb',
      path,
      message: 'the rule read nothing: the command line records no command',
    }))

  const applied = applyPendingList(
    failures,
    pending,
    (path) =>
      createRuleFailure(COMMAND_GRAMMAR_CHARACTERISTICS_BY_RULE, {
        rule: 'interaction-capability/learnability/command-grammar/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    // A command line its contract does not record names no command to read
    failures
      .filter(
        ({ rule }) =>
          rule === 'interaction-capability/learnability/command-grammar/command-line-not-recorded',
      )
      .map((by) => ({
        rule: 'interaction-capability/learnability/command-grammar/command-not-noun-verb',
        path: by.path,
        by,
      })),
  )

  return { failures: applied.failures, notices: [...applied.notices, ...notices] }
}
