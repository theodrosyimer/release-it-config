/**
 * The project's release workflow: the owner's template, never one written anew (AGENTS.md). The
 * setup changes only what the project makes it change: the CI workflow it runs after, the action
 * digests the project already pins, a build in place of the compiled output a CI workflow of the
 * project's own does not upload (none without a build script), and, for a target other than npm,
 * every npm step and the `id-token: write` permission only npm's trusted publishing uses; and the
 * documents a push may change without a CI run, which the release then does not wait for.
 */
import {
  type Document,
  Scalar,
  type YAMLMap,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  visit,
} from 'yaml'

import {
  GITHUB_PACKAGES_REGISTRY_URL,
  type ReleaseTarget,
} from '#/release/contracts/release-targets'
import type { Documents } from '#/release/slices/set-up-project/checked-documents'
import { archiveCompiledOutput } from '#/release/slices/set-up-project/compiled-output-archive'
import { usePins } from '#/release/slices/set-up-project/project-workflows'

export type ReleaseWorkflowOptions = {
  /** The owner's release workflow, templates/npm-registry/pnpm11+/release.yml. */
  template: string
  target: ReleaseTarget
  /** The CI workflow the release runs after. */
  ciWorkflowName: string
  actionPins: ReadonlyMap<string, string>
  hasBuildScript: boolean
  /** The CI workflow the setup wrote uploads the compiled output, which the release downloads. */
  downloadsCompiledOutput: boolean
  /** The compiled output is a monorepo's, every package's in one archive. */
  isArchived: boolean
  /** A monorepo publishes every workspace package that is not private, at one version. */
  isMonorepo: boolean
  /** The documents that run no CI, none when the CI is the project's own: a tested commit they alone followed is released. */
  documents: Documents
}

const JOB = 'release-and-publish'

const STEP = {
  tested: 'Release only the commit CI tested',
  installNode: 'Install Node.js',
  verifyNpm: 'Verify NPM CLI for Trusted Publishing',
  download: 'Download compiled output',
  release: 'Release and Publish',
  publish: 'Publish',
} as const

const NON_NPM_PERMISSIONS_COMMENT =
  ' ✅ Only the permissions the release uses: its commit, its tag and its GitHub release'

/** A map the template must hold; the template is this package's own, so a missing one is a bug. */
const getMap = (node: unknown, place: string): YAMLMap => {
  if (isMap(node)) return node
  throw new Error(`the release workflow template has no ${place}`)
}

const getJob = (document: Document): YAMLMap =>
  getMap(getMap(document.get('jobs'), 'jobs').get(JOB), `job ${JOB}`)

const getSteps = (job: YAMLMap) => {
  const steps = job.get('steps')

  if (isSeq(steps)) return steps
  throw new Error(`the release workflow template's job ${JOB} has no steps`)
}

const findStep = (job: YAMLMap, name: string): YAMLMap =>
  getMap(
    getSteps(job).items.find((step) => isMap(step) && step.get('name') === name),
    `step ${name}`,
  )

const removeSteps = (job: YAMLMap, names: Array<string>): void => {
  const steps = getSteps(job)
  steps.items = steps.items.filter(
    (step) => !(isMap(step) && names.includes(String(step.get('name')))),
  )
}

/** One value a line, as the template writes a list its script reads; an empty text for none. */
const createLines = (values: ReadonlyArray<string>): Scalar => {
  const lines = new Scalar(values.join('\n'))
  lines.type = values.length === 0 ? Scalar.QUOTE_DOUBLE : Scalar.BLOCK_LITERAL

  return lines
}

/**
 * Each a plain path, which git reads as the file of that name or all a folder of that name holds, as
 * the CI workflow's paths say it twice for GitHub. `literal` keeps git from reading any wildcard.
 */
const nameDocuments = (job: YAMLMap, { skipped, checked }: Documents): void => {
  const environment = getMap(findStep(job, STEP.tested).get('env'), `${STEP.tested}'s env`)
  environment.set('DOCUMENTS', createLines(skipped.map((path) => `:(literal,exclude)${path}`)))
  environment.set('CHECKED_DOCUMENTS', createLines(checked.map((path) => `:(literal)${path}`)))
}

const chainAfter = (document: Document, ciWorkflowName: string): void => {
  const name = new Scalar(ciWorkflowName)
  name.type = Scalar.QUOTE_SINGLE
  const workflows = getMap(
    getMap(document.get('on'), 'on').get('workflow_run'),
    'workflow_run',
  ).get('workflows')

  if (!isSeq(workflows))
    throw new Error("the release workflow template's workflow_run names no workflows")
  workflows.items = [name]
}

const removeNpm = (job: YAMLMap): void => {
  const permissionsPair = job.items.find(
    (pair) => isScalar(pair.key) && pair.key.value === 'permissions',
  )

  if (permissionsPair !== undefined && isScalar(permissionsPair.key))
    permissionsPair.key.commentBefore = NON_NPM_PERMISSIONS_COMMENT
  getMap(job.get('permissions'), 'permissions').delete('id-token')
  getMap(findStep(job, STEP.installNode).get('with'), `${STEP.installNode}'s with`).delete(
    'registry-url',
  )
  removeSteps(job, [STEP.verifyNpm, STEP.publish])
}

/** The step that builds the package, in the place of the compiled output's download. */
const BUILD_STEP = {
  name: 'Build Package',
  if: "steps.tested.outputs.current == 'true'",
  run: 'pnpm build',
}

/**
 * No compiled output to download: the project's own CI workflow uploads none, so the release
 * builds the package (when it has a build script), and needs no `actions: read`.
 */
const buildInPlace = (document: Document, job: YAMLMap, hasBuildScript: boolean): void => {
  getMap(job.get('permissions'), 'permissions').delete('actions')
  const steps = getSteps(job)
  const download = steps.items.findIndex(
    (step) => isMap(step) && step.get('name') === STEP.download,
  )

  if (download === -1) throw new Error(`the release workflow template has no step ${STEP.download}`)
  const build = document.createNode(BUILD_STEP)
  build.spaceBefore = true
  steps.items.splice(download, 1, ...(hasBuildScript ? [build] : []))
}

/** The template's publish, for every workspace package that is not private, the root left out. */
const publishWorkspace = (document: Document, job: YAMLMap): void => {
  const publish = findStep(job, STEP.publish)
  const run = String(publish.get('run')).replaceAll('pnpm publish', 'pnpm -r publish')
  publish.set('run', document.createNode(run))
}

const GITHUB_PACKAGES_PERMISSIONS_COMMENT =
  ' ✅ Only the permissions the release uses: its commit, its tag, its GitHub release, and the package GitHub Packages holds'

// GitHub Packages: its registry, the workflow's own token, and none of npm's trusted publishing
const publishToGithubPackages = (document: Document, job: YAMLMap, isMonorepo: boolean): void => {
  const permissionsPair = job.items.find(
    (pair) => isScalar(pair.key) && pair.key.value === 'permissions',
  )

  if (permissionsPair !== undefined && isScalar(permissionsPair.key))
    permissionsPair.key.commentBefore = GITHUB_PACKAGES_PERMISSIONS_COMMENT
  const permissions = getMap(job.get('permissions'), 'permissions')
  permissions.delete('id-token')
  permissions.set('packages', document.createNode('write'))
  getMap(findStep(job, STEP.installNode).get('with'), `${STEP.installNode}'s with`).set(
    'registry-url',
    document.createNode(GITHUB_PACKAGES_REGISTRY_URL),
  )
  removeSteps(job, [STEP.verifyNpm])
  const publish = findStep(job, STEP.publish)
  publish.set('run', document.createNode(isMonorepo ? 'pnpm -r publish' : 'pnpm publish'))
  publish.set('env', document.createNode({ NODE_AUTH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }))
  // GitHub Packages has no trusted publishing: the workflow's own token is its only way in, so
  // zizmor's advice to use trusted publishing has nothing to apply to here
  const run = publish.items.find((pair) => isScalar(pair.key) && pair.key.value === 'run')

  if (run !== undefined && isScalar(run.key))
    run.key.commentBefore = ' zizmor: ignore[use-trusted-publishing]'
}

const giveVsceToken = (document: Document, job: YAMLMap): void => {
  const environment = getMap(findStep(job, STEP.release).get('env'), `${STEP.release}'s env`)
  environment.set('VSCE_PAT', document.createNode('${{ secrets.VSCE_PAT }}'))
}

/**
 * Every double-quoted string in single quotes, as the owner's oxfmt preset (`singleQuote: true`)
 * prints YAML, so the written workflow passes the project's format check: the template's own
 * quotes are double. A string holding a single quote, a backslash or a line break keeps its double
 * quotes, which oxfmt keeps too.
 */
const useSingleQuotes = (document: Document): void => {
  visit(document, {
    Scalar: (_key, node) => {
      if (node.type !== Scalar.QUOTE_DOUBLE || /['\\\n]/.test(String(node.value))) return
      node.type = Scalar.QUOTE_SINGLE
    },
  })
}

export const createReleaseWorkflow = ({
  template,
  target,
  ciWorkflowName,
  actionPins,
  hasBuildScript,
  downloadsCompiledOutput,
  isArchived,
  isMonorepo,
  documents,
}: ReleaseWorkflowOptions): string => {
  const document = parseDocument(usePins(template, actionPins))
  const job = getJob(document)

  chainAfter(document, ciWorkflowName)
  nameDocuments(job, documents)

  if (!downloadsCompiledOutput) buildInPlace(document, job, hasBuildScript)
  else if (isArchived) archiveCompiledOutput(document, getSteps(job))

  if (target === 'github-packages') publishToGithubPackages(document, job, isMonorepo)
  else if (target !== 'npm') removeNpm(job)

  if (target === 'npm' && isMonorepo) publishWorkspace(document, job)

  if (target === 'vscode-marketplace') giveVsceToken(document, job)
  useSingleQuotes(document)

  return document.toString({ lineWidth: 0, flowCollectionPadding: false })
}
