/**
 * Mutation matrix (prd.json fitness/delivery/continuous-integration/mutation-matrix): A workflow that runs mutation tests from a matrix of packages lists exactly the packages that have some, so none is left untested in CI.
 */
import { parse } from 'yaml'
import { z } from 'zod'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const MUTATION_MATRIX_RULES = [
  'delivery/continuous-integration/mutation-matrix/package-left-out',
  'delivery/continuous-integration/mutation-matrix/package-without-mutation-tests',
  'delivery/continuous-integration/mutation-matrix/pending-entry-fixed',
  'delivery/continuous-integration/mutation-matrix/no-workflow-read',
] as const

type MutationMatrixRule = (typeof MUTATION_MATRIX_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (mutation-matrix.decisions.json, checklist-characteristic).
 */
export const MUTATION_MATRIX_CHARACTERISTICS_BY_RULE = {
  'delivery/continuous-integration/mutation-matrix/package-left-out': [
    'delivery.continuous-integration',
    'delivery.verification',
  ],
  'delivery/continuous-integration/mutation-matrix/package-without-mutation-tests': [
    'delivery.continuous-integration',
  ],
  'delivery/continuous-integration/mutation-matrix/pending-entry-fixed': [
    'delivery.continuous-integration',
  ],
  'delivery/continuous-integration/mutation-matrix/no-workflow-read': [
    'delivery.continuous-integration',
  ],
} as const satisfies Record<MutationMatrixRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const MUTATION_MATRIX_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no workflow'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface MutationMatrixInput extends JudgedInput<MutationMatrixRule> {
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE = 'When Mutation Testing Runs, "The checks that hold the cadence"'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'package-left-out': 'no workflow runs mutation tests from a matrix of packages',
  'package-without-mutation-tests': 'no workflow runs mutation tests from a matrix of packages',
} as const

type ContentRule = keyof typeof NOTHING_READ

const CONTENT_RULES = [
  'package-left-out',
  'package-without-mutation-tests',
] as const satisfies ReadonlyArray<ContentRule>

const SCRIPT = 'test:mutation'

const workflowSchema = z.object({
  jobs: z.record(
    z.string(),
    z.object({
      strategy: z.object({ matrix: z.record(z.string(), z.unknown()) }).optional(),
      steps: z.array(z.object({ run: z.string().optional() })).default([]),
    }),
  ),
})
const manifestSchema = z.object({
  name: z.string().optional(),
  scripts: z.record(z.string(), z.string()).default({}),
})

type MatrixJob = {
  readonly path: string
  readonly job: string
  readonly listed: ReadonlyArray<string>
}

// The jobs of a workflow that run mutation tests from a list of packages
const findMatrixJobs = ({ path, text }: JudgedFile): Array<MatrixJob> => {
  const workflow = workflowSchema.safeParse(parse(text))

  if (!workflow.success) return []

  return Object.entries(workflow.data.jobs)
    .filter(([, { steps }]) => steps.some(({ run }) => run?.includes(SCRIPT)))
    .flatMap(([job, { strategy }]) =>
      Object.values(strategy?.matrix ?? {}).flatMap((values) => {
        const listed = z.array(z.string()).safeParse(values)

        return listed.success ? [{ path, job, listed: listed.data }] : []
      }),
    )
}

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { packages }: MutationMatrixInput,
): Judgement<ContentRule> => {
  const jobs = sources.flatMap(findMatrixJobs)
  // The root's own script runs the packages': it is no package to list
  const mutating = packages
    .filter(({ path }) => path !== '.')
    .map(({ manifest }) => manifestSchema.parse(manifest))
    .flatMap(({ name, scripts }) =>
      name !== undefined && scripts[SCRIPT] !== undefined ? [name] : [],
    )

  return {
    breaches: [
      ...jobs.flatMap(({ path, job, listed }) =>
        mutating
          .filter((name) => !listed.includes(name))
          .map((name) => ({
            rule: 'package-left-out' as const,
            path,
            problem: `its job ${job} leaves out ${name}, which has a ${SCRIPT} script: CI never runs its mutation tests`,
            fix: `add ${name} to the job's matrix`,
            see: SEE_RULE,
          })),
      ),
      ...jobs.flatMap(({ path, job, listed }) =>
        listed
          .filter((name) => !mutating.includes(name))
          .map((name) => ({
            rule: 'package-without-mutation-tests' as const,
            path,
            problem: `its job ${job} lists ${name}, no package with a ${SCRIPT} script: the job tests nothing`,
            fix: `remove ${name} from the job's matrix`,
            see: SEE_RULE,
          })),
      ),
      ...jobs.flatMap(({ path, job, listed }) =>
        listed
          .filter((name, index) => mutating.includes(name) && listed.indexOf(name) < index)
          .map((name) => ({
            rule: 'package-without-mutation-tests' as const,
            path,
            problem: `its job ${job} lists ${name} more than once: CI runs the same mutation tests twice`,
            fix: `list ${name} once`,
            see: SEE_RULE,
          })),
      ),
    ],
    unread: jobs.length > 0 ? [] : CONTENT_RULES,
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkMutationMatrix = (input: MutationMatrixInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/continuous-integration/mutation-matrix',
      characteristicsByRule: MUTATION_MATRIX_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-workflow-read',
        problem: 'the check read no workflow: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
