/**
 * A project's CI workflow, written from my CI template (templates/npm-registry/pnpm11+-oxc/
 * main.yml) when it has none: a single package's, or a monorepo's (monorepo-ci-workflow.ts).
 */
import { type Document, isMap, isSeq, parseDocument } from 'yaml'

import type { Documents } from '#/release/slices/set-up-project/checked-documents'
import {
  type Monorepo,
  listMonorepoScripts,
  runInMonorepo,
} from '#/release/slices/set-up-project/monorepo-ci-workflow'
import type { MissingScript } from '#/release/slices/set-up-project/set-up-project.errors'
import type { TestConfigContract } from '#/release/slices/set-up-project/test-config-contract'

/** The name my CI template gives the workflow, the one the release's `workflow_run` names. */
export const CI_WORKFLOW_NAME = 'NPM Package CI'

/** The first line of a CI workflow the setup writes: a workflow without it is the project's own. */
export const CI_WORKFLOW_MARKER =
  '# Written by `release-it-config project setup` from my CI template: run the setup again to change it.'

/** The versions before 6 named the command `setup`: the workflows they wrote are the setup's too. */
const WRITTEN_BY_SETUP = /^# Written by `release-it-config (?:project )?setup` from my CI template/

export const isWrittenBySetup = (workflowText: string): boolean =>
  WRITTEN_BY_SETUP.test(workflowText)

export type CiWorkflowOptions = {
  /** My CI template, templates/npm-registry/pnpm11+-oxc/main.yml. */
  template: string
  testConfig: TestConfigContract
  /** The names of the project's package.json scripts, at its root. */
  scripts: ReadonlyArray<string>
  /** The monorepo the project is; none for a single package. */
  monorepo: Monorepo | undefined
}

/** The scripts the template's steps can run in the project. */
const listScripts = ({ scripts, monorepo }: CiWorkflowOptions): ReadonlyArray<string> =>
  monorepo === undefined ? scripts : listMonorepoScripts(scripts, monorepo)

/** The step of my template that checks the contract reference of a package that records its contract. */
const CONTRACT_CHECK = 'pnpm exec contract reference check'

/** The script a step runs, `pnpm <script>`; none for `pnpm ci`, the install, and any other step. */
const getScript = (step: unknown): string | undefined => {
  const run = isMap(step) ? step.get('run') : undefined

  return /^pnpm (?!ci$)([\w:-]+)$/.exec(String(run))?.[1]
}

const isDownload = (step: unknown): boolean =>
  isMap(step) && String(step.get('uses')).startsWith('actions/download-artifact@')

/** Leaves out each step whose script the project lacks, and each job left with no script to run. */
const leaveOutMissingScripts = (document: Document, scripts: ReadonlyArray<string>): void => {
  const jobs = document.get('jobs')

  if (!isMap(jobs)) return
  const leftOut = jobs.items.flatMap(({ key, value }) => {
    const steps = isMap(value) ? value.get('steps') : undefined

    if (!isSeq(steps) || !steps.items.some((step) => getScript(step) !== undefined)) return []
    steps.items = steps.items.filter((step) => {
      const script = getScript(step)

      return script === undefined || scripts.includes(script)
    })

    return steps.items.some((step) => getScript(step) !== undefined) ? [] : [String(key)]
  })

  for (const name of leftOut) jobs.delete(name)

  for (const { value } of jobs.items) {
    if (!isMap(value)) continue
    const needs = value.get('needs')
    const steps = value.get('steps')

    if (isSeq(needs)) needs.items = needs.items.filter((need) => !leftOut.includes(String(need)))

    // The one job it waits on, the build, is left out: it has nothing to wait for, nor to download,
    // and its tests run on the source, which the package ships
    if (!leftOut.includes(String(needs)) || !isSeq(steps)) continue
    value.delete('needs')
    value.delete('env')
    steps.items = steps.items.filter((step) => !isDownload(step))
  }
}

const leaveOutContractCheck = (document: Document): void => {
  const steps = document.getIn(['jobs', 'static', 'steps'])

  if (isSeq(steps))
    steps.items = steps.items.filter((step) => !isMap(step) || step.get('run') !== CONTRACT_CHECK)
}

/** The scripts my template runs that every package has, and this one lacks. */
export const findMissingScripts = (options: CiWorkflowOptions): Array<MissingScript> => {
  const { template, testConfig } = options
  const scripts = listScripts(options)

  return [
    ...testConfig.TEST_SCRIPTS.filter(({ writtenWhen }) => writtenWhen === 'always').map(
      ({ name }) => ({ name, setUpBy: testConfig.SETUP_COMMAND }),
    ),
    ...testConfig.CALLED_SCRIPTS.map(({ name, setUpBy }) => ({ name, setUpBy })),
  ].filter(({ name }) => template.includes(`run: pnpm ${name}\n`) && !scripts.includes(name))
}

/** Each job stops at the CI budget, and the last one fails a run that went past it. */
const holdToBudget = (document: Document, seconds: number): void => {
  const jobs = document.get('jobs')

  if (!isMap(jobs)) return

  for (const { value } of jobs.items)
    if (isMap(value)) value.set('timeout-minutes', Math.ceil(seconds / 60))
  document.setIn(['jobs', 'budget', 'steps', 0, 'env', 'BUDGET_SECONDS'], seconds)
}

/**
 * GitHub reads the last pattern a file matches: every file, documents out, the checked ones back.
 * Each path is written twice, as the file of that name and as all a folder of that name holds, which
 * is how git reads a plain path in the release workflow.
 */
const leaveOutDocuments = (document: Document, { skipped, checked }: Documents): void => {
  document.setIn(
    ['on', 'push', 'paths'],
    document.createNode([
      '**',
      ...skipped.flatMap((path) => [`!${path}`, `!${path}/**`]),
      ...checked.flatMap((path) => [path, `${path}/**`]),
    ]),
  )
}

export const createCiWorkflow = (
  options: CiWorkflowOptions & {
    /** Whether the package records its contract with @thyi/contract. */
    recordsContract: boolean
    documents: Documents
  },
): string => {
  const { template, testConfig, recordsContract, monorepo, documents } = options
  const document = parseDocument(template)

  leaveOutMissingScripts(document, listScripts(options))

  if (monorepo !== undefined) runInMonorepo(document, monorepo)

  if (!recordsContract) leaveOutContractCheck(document)
  holdToBudget(document, testConfig.BUDGETS.ci.seconds)
  leaveOutDocuments(document, documents)

  return `${CI_WORKFLOW_MARKER}\n${document.toString({ lineWidth: 0, flowCollectionPadding: false })}`
}
