/**
 * The project's release workflow: the owner's template, never one written anew (AGENTS.md). The
 * setup changes only what the project makes it change: the CI workflow it runs after, the action
 * digests the project already pins, the steps of a
 * tool the project does not have, and, for a target other than npm, every npm step and the
 * `id-token: write` permission only npm's trusted publishing uses.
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
import { usePins } from '#/release/slices/set-up-project/project-workflows'

/** The owner's two release workflows (templates/npm-registry/): the second re-runs Oxc's checks first. */
export type ReleaseWorkflowTemplates = { standard: string; oxc: string }

export type ReleaseWorkflowOptions = {
  templates: ReleaseWorkflowTemplates
  target: ReleaseTarget
  /** The CI workflow the release runs after. */
  ciWorkflowName: string
  actionPins: ReadonlyMap<string, string>
  hasBuildScript: boolean
  /** A monorepo publishes every workspace package that is not private, at one version. */
  isMonorepo: boolean
  tools: { oxfmt: boolean; oxlint: boolean }
}

/** The publish of a monorepo: every workspace package that is not private, the root left out. */
const MONOREPO_PUBLISH = 'pnpm -r publish --access public'

/** The provenance line of a monorepo: one per published workspace package. */
const MONOREPO_PROVENANCE = `pnpm -r exec node -e "const p = require('./package.json'); if (!p.private) console.log('🔍 Verify at: https://npmjs.com/package/' + p.name)"`

const JOB = 'release-and-publish'

const STEP = {
  installNode: 'Install Node.js',
  upgradeNpm: 'Upgrade to Latest NPM CLI',
  verifyNpm: 'Verify NPM CLI for Trusted Publishing',
  build: 'Build Package',
  oxfmt: 'Check formatting (oxfmt)',
  oxlint: 'Lint and typecheck (oxlint, replaces `tsc --noEmit`)',
  release: 'Release and Publish',
  publish: 'Publish',
  verifyProvenance: 'Verify Provenance',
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
  removeSteps(job, [STEP.upgradeNpm, STEP.verifyNpm, STEP.publish, STEP.verifyProvenance])
}

const publishWorkspace = (document: Document, job: YAMLMap): void => {
  findStep(job, STEP.publish).set('run', document.createNode(MONOREPO_PUBLISH))
  findStep(job, STEP.verifyProvenance).set('run', document.createNode(MONOREPO_PROVENANCE))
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
  removeSteps(job, [STEP.upgradeNpm, STEP.verifyNpm, STEP.verifyProvenance])
  const publish = findStep(job, STEP.publish)
  publish.set('run', document.createNode(isMonorepo ? 'pnpm -r publish' : 'pnpm publish'))
  publish.set('env', document.createNode({ NODE_AUTH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }))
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
  templates,
  target,
  ciWorkflowName,
  actionPins,
  hasBuildScript,
  isMonorepo,
  tools,
}: ReleaseWorkflowOptions): string => {
  const usesOxc = tools.oxfmt || tools.oxlint
  const document = parseDocument(usePins(usesOxc ? templates.oxc : templates.standard, actionPins))
  const job = getJob(document)

  chainAfter(document, ciWorkflowName)

  if (usesOxc && !tools.oxfmt) removeSteps(job, [STEP.oxfmt])

  if (usesOxc && !tools.oxlint) removeSteps(job, [STEP.oxlint])

  if (!hasBuildScript) removeSteps(job, [STEP.build])

  if (target === 'github-packages') publishToGithubPackages(document, job, isMonorepo)
  else if (target !== 'npm') removeNpm(job)

  if (target === 'npm' && isMonorepo) publishWorkspace(document, job)

  if (target === 'vscode-marketplace') giveVsceToken(document, job)
  useSingleQuotes(document)

  return document.toString({ lineWidth: 0, flowCollectionPadding: false })
}
