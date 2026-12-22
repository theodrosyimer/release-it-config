/**
 * What my CI template runs in a monorepo: the same jobs, each step over every package. The types and
 * the unit tests are scripts of the packages, which turbo runs from the root; the fitness functions
 * run once, at the root.
 */
import { type Document, isMap, isSeq } from 'yaml'

import type { WorkspacePackage } from '#/release/domain/workspace.port'
import { archiveCompiledOutput } from '#/release/slices/set-up-project/compiled-output-archive'

export type Monorepo = {
  /** The workspace's packages, the root left out. */
  packages: ReadonlyArray<WorkspacePackage>
  /** Whether fitness set the root up. */
  hasFitness: boolean
}

/** The scripts of my template a monorepo's packages hold, none of them at its root. */
const PACKAGE_SCRIPTS = ['ts:check', 'test:unit', 'test:component']

/**
 * How turbo runs the tests on the compiled output: `--only` leaves out the builds the tasks depend
 * on, and `--env-mode=loose` hands each package TEST_COMPILED_OUTPUT, which turbo keeps back otherwise.
 */
const ON_COMPILED_OUTPUT = '--only --env-mode=loose'

/** What a step of my template runs in a monorepo, by what it runs in a single package. */
const RUN_BY_SINGLE_PACKAGE_RUN: Readonly<Record<string, string>> = {
  'pnpm ts:check': 'pnpm exec turbo run ts:check',
  'pnpm test:architecture': 'pnpm exec fitness project check',
  'pnpm test:unit': `pnpm exec turbo run test:unit ${ON_COMPILED_OUTPUT}`,
  'pnpm test:component': `pnpm exec turbo run test:component ${ON_COMPILED_OUTPUT}`,
  'pnpm test:integration': `pnpm exec turbo run test:integration ${ON_COMPILED_OUTPUT}`,
  'pnpm test:e2e': `pnpm exec turbo run test:e2e ${ON_COMPILED_OUTPUT}`,
}

const MUTATION_SCRIPT = 'test:mutation'

const listMutatingPackages = (packages: Monorepo['packages']): Array<string> =>
  packages
    .filter(({ scripts }) => scripts.includes(MUTATION_SCRIPT))
    .flatMap(({ name }) => (name === undefined ? [] : [name]))
    .sort()

/** The scripts the template's steps find in a monorepo: the root's, and those of its packages. */
export const listMonorepoScripts = (
  rootScripts: ReadonlyArray<string>,
  { packages, hasFitness }: Monorepo,
): Array<string> => [
  ...rootScripts.filter((name) => name !== MUTATION_SCRIPT),
  ...(listMutatingPackages(packages).length > 0 ? [MUTATION_SCRIPT] : []),
  ...PACKAGE_SCRIPTS.filter((name) => packages.some(({ scripts }) => scripts.includes(name))),
  ...(hasFitness ? ['test:architecture'] : []),
]

/**
 * The mutation job, once per mutating package and in parallel, each package's verdict under its own
 * name: one that fails never stops the others (the mutation cadence note, "The full test in CI").
 */
const mutateEachPackage = (document: Document, packages: Monorepo['packages']): void => {
  const job = document.getIn(['jobs', 'mutation-tests'])

  if (!isMap(job)) return
  job.set('name', 'Mutation tests (${{ matrix.package }})')
  job.set(
    'strategy',
    document.createNode({
      'fail-fast': false,
      matrix: { package: listMutatingPackages(packages) },
    }),
  )
  const steps = job.get('steps')
  const step = isSeq(steps)
    ? steps.items.find((item) => isMap(item) && item.get('run') === `pnpm ${MUTATION_SCRIPT}`)
    : undefined

  if (!isMap(step)) return
  step.set('env', document.createNode({ PACKAGE: '${{ matrix.package }}' }))
  step.set('run', `pnpm --filter "$PACKAGE" ${MUTATION_SCRIPT}`)
}

/** The template's document, its steps made a monorepo's. */
export const runInMonorepo = (document: Document, { packages }: Monorepo): void => {
  mutateEachPackage(document, packages)
  const jobs = document.get('jobs')

  if (!isMap(jobs)) return

  for (const { value: job } of jobs.items) {
    const steps = isMap(job) ? job.get('steps') : undefined

    if (!isSeq(steps)) continue
    archiveCompiledOutput(document, steps)

    for (const step of steps.items) {
      const run = isMap(step) ? RUN_BY_SINGLE_PACKAGE_RUN[String(step.get('run'))] : undefined

      if (isMap(step) && run !== undefined) step.set('run', run)
    }
  }
}
