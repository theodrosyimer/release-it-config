/**
 * Workflow scripts (prd.json fitness/maintainability/testability/workflow-scripts): a step of a workflow
 * runs one command, so every program a project runs in CI is a file a test can start.
 */
import { LineCounter, isMap, isSeq, parseDocument } from 'yaml'
import { z } from 'zod'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { holdsProgram } from '#/maintainability/testability/workflow-scripts/holds-program/holds-program'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const WORKFLOW_SCRIPTS_RULES = [
  'maintainability/testability/workflow-scripts/script-in-workflow',
  'maintainability/testability/workflow-scripts/pending-entry-fixed',
  'maintainability/testability/workflow-scripts/no-file-read',
] as const

type WorkflowScriptsRule = (typeof WORKFLOW_SCRIPTS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (workflow-scripts.decisions.json, checklist-characteristic).
 */
export const WORKFLOW_SCRIPTS_CHARACTERISTICS_BY_RULE = {
  'maintainability/testability/workflow-scripts/script-in-workflow': [
    'maintainability.testability',
    'requirements.traceability',
  ],
  'maintainability/testability/workflow-scripts/pending-entry-fixed': [
    'maintainability.testability',
  ],
  'maintainability/testability/workflow-scripts/no-file-read': ['maintainability.testability'],
} as const satisfies Record<WorkflowScriptsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const WORKFLOW_SCRIPTS_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  { input: 'the pending list', emptyScenarios: ['Every step runs one command'] },
] as const

export type WorkflowScriptsInput = JudgedInput<WorkflowScriptsRule>

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'script-in-workflow': "no file holds a workflow's steps" } as const

type ContentRule = keyof typeof NOTHING_READ

// The part of a step this check reads
const stepSchema = z.object({
  name: z.string().optional(),
  run: z.string().optional(),
  shell: z.string().optional(),
  uses: z.string().optional(),
  with: z.object({ script: z.unknown().optional() }).optional(),
})

// A step, the line it starts on and its name, as GitHub shows one with none
type Step = { readonly line: number; readonly name: string; readonly isProgram: boolean }

// The action that runs the JavaScript its step gives it
const GITHUB_SCRIPT = 'actions/github-script@'

// A shell a step may name, by its name, its path or its command line; any other runs another language
const SHELL = /(?:^|[/\s])(?:bash|sh|zsh|pwsh|powershell|cmd)\b/

// The steps of a workflow's jobs, or of a composite action
const listSteps = (text: string): Array<Step> => {
  const lineCounter = new LineCounter()
  const { contents, errors } = parseDocument(text, { lineCounter })

  if (errors.length > 0) return []
  const [jobs, runs] = ['jobs', 'runs'].map((key) =>
    isMap(contents) ? contents.get(key) : undefined,
  )

  return [...(isMap(jobs) ? jobs.items.map(({ value }) => value) : []), runs]
    .map((holder) => (isMap(holder) ? holder.get('steps') : undefined))
    .flatMap((steps) => (isSeq(steps) ? steps.items : []))
    .filter(isMap)
    .map((step) => {
      const { data } = stepSchema.safeParse(step.toJSON())
      const { name, run = '', shell = 'bash', uses = '', with: given } = data ?? {}

      return {
        line: lineCounter.linePos(step.range[0]).line,
        name: name ?? `Run ${(run || uses).trim().split('\n')[0] ?? ''}`,
        isProgram:
          !SHELL.test(shell) ||
          holdsProgram(run) ||
          (uses.startsWith(GITHUB_SCRIPT) && given?.script !== undefined),
      }
    })
}

// A workflow or a composite action where GitHub reads one
const READ_BY_GITHUB = /(?:^|\/)\.github\/(?:workflows\/[^/]+|actions\/.+\/action)\.ya?ml$/

const isBroken = ({ path, text }: JudgedFile): boolean =>
  READ_BY_GITHUB.test(path) && parseDocument(text).errors.length > 0

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const steps = sources.flatMap(({ path, text }) =>
    listSteps(text).map((step) => ({ ...step, path })),
  )

  return {
    breaches: steps
      .filter(({ isProgram }) => isProgram)
      .map(({ path, line, name }) => ({
        rule: 'script-in-workflow',
        path,
        problem: `line ${String(line)}, the step ${name}, holds a program: GitHub alone runs it, so no test starts it`,
        fix: 'give each command its own step; commands that share a value or a condition go into a script the step calls, its scenarios in a prd.json first',
        see: 'rules/specs-before-tests-for-existing-code.md',
      })),
    // A workflow that is no YAML was read, and its notice says it was not judged
    unread: steps.length > 0 || sources.some(isBroken) ? [] : ['script-in-workflow'],
  }
}

/** The check as the runner runs it: its failures, and its notices. */
export const checkWorkflowScripts = (input: WorkflowScriptsInput): CheckResult => {
  const broken = input.sources.filter(isBroken).map(({ path }) => path)
  const { failures, notices } = judgeFiles(
    {
      name: 'maintainability/testability/workflow-scripts',
      characteristicsByRule: WORKFLOW_SCRIPTS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-file-read',
        problem: 'the check read no file: an empty read is a broken read',
      },
    },
    // Nothing says that the fault of a workflow that was not judged is fixed
    { ...input, pending: input.pending.filter(({ path }) => !broken.includes(path)) },
    judge,
  )

  return {
    failures,
    notices: [
      ...notices,
      ...broken.map((path) => ({
        rule: 'maintainability/testability/workflow-scripts/script-in-workflow',
        path,
        message: 'it is no valid YAML, so its steps were not judged',
      })),
    ],
  }
}
