/**
 * A single package's CI workflow, written from my CI template (templates/npm-registry/
 * pnpm11+-oxc/main.yml) when the project has none: the setup changes only what the project and
 * its test-config contract make it change, and marks the file as its own, so a later run writes it
 * again.
 */
import { type Document, type YAMLMap, isMap, isSeq, parseDocument } from 'yaml'

import { usePins } from '#/release/slices/set-up-project/project-workflows'
import { useSingleQuotes } from '#/release/slices/set-up-project/release-workflow'
import type { MissingScript } from '#/release/slices/set-up-project/set-up-project.errors'
import type { TestConfigContract } from '#/release/slices/set-up-project/test-config-contract'

/** The first line of a CI workflow the setup wrote: a workflow without it is the project's own. */
export const CI_WORKFLOW_MARKER =
  '# Written by `release-it-config setup` from my CI template: run the setup again to change it.'

export type CiWorkflowOptions = {
  /** My CI template, templates/npm-registry/pnpm11+-oxc/main.yml. */
  template: string
  testConfig: TestConfigContract
  /** The names of the project's package.json scripts. */
  scripts: ReadonlyArray<string>
  actionPins: ReadonlyMap<string, string>
}

const BUDGET_JOB = 'budget'

/** The name a workflow's `name` gives it, the one the release's `workflow_run` names it by. */
export const getWorkflowName = (text: string): string => {
  const name: unknown = parseDocument(text).get('name')

  if (typeof name === 'string') return name
  throw new Error('the CI workflow template has no name')
}

const getJobs = (document: Document): YAMLMap => {
  const jobs = document.get('jobs')

  if (isMap(jobs)) return jobs
  throw new Error('the CI workflow template has no jobs')
}

/** The script a step runs, `pnpm <script>`; none for any other step. */
const getScript = (step: unknown): string | undefined => {
  const run = isMap(step) ? step.get('run') : undefined

  return typeof run === 'string' ? /^pnpm ([\w:.-]+)$/.exec(run)?.[1] : undefined
}

/** Every step of the template, across its jobs. */
const getSteps = (document: Document): Array<unknown> =>
  getJobs(document).items.flatMap(({ value }) => {
    const steps = isMap(value) ? value.get('steps') : undefined

    return isSeq(steps) ? steps.items : []
  })

/**
 * The scripts the template runs that every single package must have, and lacks: test-config's
 * written always, with the command that writes them, and the scripts other packages own.
 */
const findMissingScripts = (
  document: Document,
  testConfig: TestConfigContract,
  scripts: ReadonlyArray<string>,
): Array<MissingScript> => {
  const required = new Map<string, string>([
    ...testConfig.TEST_SCRIPTS.filter(
      ({ writtenWhen, places }) =>
        writtenWhen === 'always' &&
        (places.includes('package') || places.includes('single-package-project')),
    ).map(({ name }): [string, string] => [name, testConfig.SETUP_COMMAND]),
    ...testConfig.CALLED_SCRIPTS.filter(({ form }) => form === 'script').map(
      ({ name, setUpBy }): [string, string] => [name, setUpBy],
    ),
  ])

  return getSteps(document).flatMap((step) => {
    const script = getScript(step)
    const setUpBy = script === undefined ? undefined : required.get(script)

    return script === undefined || setUpBy === undefined || scripts.includes(script)
      ? []
      : [{ name: script, setUpBy }]
  })
}

/** Jobs removed, and taken out of the jobs that wait on them. */
const removeJobs = (document: Document, names: Array<string>): void => {
  const jobs = getJobs(document)

  for (const name of names) jobs.delete(name)

  for (const { value } of jobs.items) {
    const needs = isMap(value) ? value.get('needs') : undefined

    if (isSeq(needs)) needs.items = needs.items.filter((need) => !names.includes(String(need)))
    else if (isMap(value) && names.includes(String(needs))) value.delete('needs')
  }
}

/**
 * A step whose script test-config writes only for some packages (`depends-on-react`,
 * `mutating-package`) goes when the project has no such script; a job left with no script of the
 * contract goes too, and leaves the jobs that wait on it.
 */
const keepWrittenScripts = (
  document: Document,
  testConfig: TestConfigContract,
  scripts: ReadonlyArray<string>,
): void => {
  const conditional = new Set(
    testConfig.TEST_SCRIPTS.filter(({ writtenWhen }) => writtenWhen !== 'always').map(
      ({ name }) => name,
    ),
  )
  const contractScripts = new Set([
    ...testConfig.TEST_SCRIPTS.map(({ name }) => name),
    ...testConfig.CALLED_SCRIPTS.map(({ name }) => name),
  ])
  const jobs = getJobs(document)
  const removed = jobs.items.flatMap(({ key, value }) => {
    const steps = isMap(value) ? value.get('steps') : undefined

    if (!isSeq(steps)) return []
    const before = steps.items.filter((step) => contractScripts.has(getScript(step) ?? ''))
    steps.items = steps.items.filter((step) => {
      const script = getScript(step)

      return script === undefined || !conditional.has(script) || scripts.includes(script)
    })
    const after = steps.items.filter((step) => contractScripts.has(getScript(step) ?? ''))

    return before.length > 0 && after.length === 0 ? [String(key)] : []
  })

  removeJobs(document, removed)
}

/** The step that downloads what another job uploaded. */
const isDownload = (step: unknown): boolean => {
  const uses = isMap(step) ? step.get('uses') : undefined

  return typeof uses === 'string' && uses.startsWith('actions/download-artifact@')
}

/**
 * A package with no build script compiles nothing: the job that builds goes, and so does every
 * download of what it would have uploaded.
 */
const compileNothing = (document: Document): void => {
  const jobs = getJobs(document)
  const compiling = jobs.items.flatMap(({ key, value }) => {
    const steps = isMap(value) ? value.get('steps') : undefined

    return isSeq(steps) && steps.items.some((step) => getScript(step) === 'build')
      ? [String(key)]
      : []
  })

  for (const { value } of jobs.items) {
    const steps = isMap(value) ? value.get('steps') : undefined

    if (isSeq(steps)) steps.items = steps.items.filter((step) => !isDownload(step))
  }
  removeJobs(document, compiling)
}

/** Each job stops at the CI budget, and the budget job fails a run that went past it. */
const holdToBudget = (document: Document, seconds: number): void => {
  for (const { key, value } of getJobs(document).items) {
    if (!isMap(value)) continue
    value.set('timeout-minutes', document.createNode(Math.ceil(seconds / 60)))

    if (String(key) !== BUDGET_JOB) continue
    const steps = value.get('steps')

    if (!isSeq(steps)) continue

    for (const step of steps.items) {
      const environment = isMap(step) ? step.get('env') : undefined

      if (isMap(environment) && environment.has('BUDGET_SECONDS'))
        environment.set('BUDGET_SECONDS', document.createNode(seconds))
    }
  }
}

/** The CI workflow written, or the scripts the project lacks to run it. */
export type CiWorkflowPlan =
  | { _tag: 'Written'; text: string }
  | { _tag: 'MissingScripts'; missing: Array<MissingScript> }

export const createCiWorkflow = ({
  template,
  testConfig,
  scripts,
  actionPins,
}: CiWorkflowOptions): CiWorkflowPlan => {
  const document = parseDocument(usePins(template, actionPins))
  const missing = findMissingScripts(document, testConfig, scripts)

  if (missing.length > 0) return { _tag: 'MissingScripts', missing }
  keepWrittenScripts(document, testConfig, scripts)

  if (!scripts.includes('build')) compileNothing(document)
  holdToBudget(document, testConfig.BUDGETS.ci.seconds)
  useSingleQuotes(document)

  return {
    _tag: 'Written',
    text: `${CI_WORKFLOW_MARKER}\n${document.toString({ lineWidth: 0, flowCollectionPadding: false })}`,
  }
}
