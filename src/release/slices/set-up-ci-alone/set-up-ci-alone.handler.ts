/**
 * Gives a project that is not released, or no longer, its CI alone, from its root: my CI workflow and
 * my daily vulnerability fix, as `project setup` writes them, and nothing of a release. The release it
 * had ends. What the project wrote is refused, and nothing is written, until each part is allowed.
 */
import type { Executable } from '#/core/executable'
import {
  CI_WORKFLOW_PATH,
  NODE_VERSION_PATH,
  PACKAGE_JSON_PATH,
  VULNERABILITY_FIX_WORKFLOW_PATH,
} from '#/release/contracts/project-layout'
import type { ReleaseTarget } from '#/release/contracts/release-targets'
import type { FormatterPort } from '#/release/domain/formatter.port'
import { addCiSetup, parsePackageJson, planPackageManager } from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import type { RepositoryPort } from '#/release/domain/repository.port'
import type { WorkspacePort } from '#/release/domain/workspace.port'
import { findInvalidDocument, listDocuments } from '#/release/shared/checked-documents'
import { CiWorkflowWriter } from '#/release/shared/ci-workflow-writer'
import {
  CheckedDocumentInvalidError,
  OtherPackageManagerError,
  type ProjectSetupError,
} from '#/release/shared/project-setup.errors'
import {
  getActionPins,
  readProjectWorkflows,
  useCleanInstall,
  usePins,
} from '#/release/shared/project-workflows'
import { type Refusal, isRefusal, refuse } from '#/release/shared/refusal'
import type { TestConfigContract } from '#/release/shared/test-config-contract'
import { writeProjectFiles } from '#/release/shared/write-project-files'
import { type ReleaseLeft, endRelease } from '#/release/slices/set-up-ci-alone/ended-release'
import { findReleaseLosses } from '#/release/slices/set-up-ci-alone/release-losses'
import { listReleaseWorkflows } from '#/release/slices/set-up-ci-alone/release-workflows'
import { findReplacedWorkflows } from '#/release/slices/set-up-ci-alone/replaced-workflows'
import {
  DestructiveActionError,
  NoPackageJsonError,
  ReleaseOptionError,
  type SetUpCiAloneError,
} from '#/release/slices/set-up-ci-alone/set-up-ci-alone.errors'

export type SetUpCiAloneInput = {
  /** The options about a release, `--target`, `--after` and `--private`: each is refused here. */
  target?: ReleaseTarget | undefined
  after?: string | undefined
  makesPrivate?: boolean | undefined
  /** The paths `--allow-destructive` names: what the project wrote that the run may replace or remove. */
  allowedPaths: ReadonlyArray<string>
  /** My CI workflow, as the package ships it. */
  ciTemplate: string
  /** My daily vulnerability fix, as the package ships it. */
  vulnerabilityFixTemplate: string
  /** The contract of the @thyi/test-config the project installs; none when it installs none. */
  testConfig: TestConfigContract | undefined
  /** This package's own version, which the project installs for its daily vulnerability fix. */
  version: string
  /** The pnpm this package ships with, which a project on an older one moves to. */
  packageManager: string
  /** The latest Node, the one this package runs on, for a project with no .nvmrc. */
  nodeVersion: string
}

export type SetUpCiAloneAnswer =
  | {
      _tag: 'SetUp'
      written: Array<string>
      /** The project's own CI workflows mine replaced, and the files of the release it ended. */
      removed: Array<string>
      /** What the release this run ended leaves behind; absent when it ended none. */
      left?: ReleaseLeft
    }
  | Refusal<ProjectSetupError | SetUpCiAloneError>

/** The first option about a release the run holds; none when it holds none. */
const findReleaseOption = ({
  target,
  after,
  makesPrivate,
}: Pick<SetUpCiAloneInput, 'target' | 'after' | 'makesPrivate'>): string | undefined => {
  if (target !== undefined) return '--target'

  if (after !== undefined) return '--after'

  return makesPrivate === true ? '--private' : undefined
}

export class SetUpCiAloneHandler implements Executable<SetUpCiAloneInput, SetUpCiAloneAnswer> {
  readonly project: ProjectPort
  readonly formatter: FormatterPort
  readonly ciWorkflowWriter: CiWorkflowWriter

  constructor(
    project: ProjectPort,
    repository: RepositoryPort,
    workspace: WorkspacePort,
    formatter: FormatterPort,
  ) {
    this.project = project
    this.formatter = formatter
    this.ciWorkflowWriter = new CiWorkflowWriter(project, repository, workspace)
  }

  execute({
    allowedPaths,
    ciTemplate,
    vulnerabilityFixTemplate,
    testConfig,
    version,
    packageManager,
    nodeVersion,
    ...releaseOptions
  }: SetUpCiAloneInput): SetUpCiAloneAnswer {
    const releaseOption = findReleaseOption(releaseOptions)

    if (releaseOption !== undefined) return refuse(new ReleaseOptionError(releaseOption))
    const packageJsonText = this.project.readText(PACKAGE_JSON_PATH)

    if (packageJsonText === undefined) return refuse(new NoPackageJsonError())
    const packageJson = parsePackageJson(packageJsonText)
    const invalidDocument = findInvalidDocument(packageJson.fields)

    if (invalidDocument !== undefined)
      return refuse(new CheckedDocumentInvalidError(invalidDocument))
    const packageManagerPlan = planPackageManager(packageJson.fields, packageManager)

    if (packageManagerPlan._tag === 'OtherManager')
      return refuse(new OtherPackageManagerError(packageManagerPlan.packageManager))
    const movedTo = packageManagerPlan._tag === 'Move' ? packageManagerPlan.to : undefined
    const everyWorkflow = readProjectWorkflows(this.project)

    const replacements = findReplacedWorkflows(everyWorkflow)
    const replaced = everyWorkflow.filter(({ path }) =>
      replacements.some((replacement) => replacement.path === path),
    )
    const releaseWorkflows = listReleaseWorkflows(everyWorkflow)
    const workflows = everyWorkflow.filter(
      (workflow) => !replaced.includes(workflow) && !releaseWorkflows.includes(workflow.path),
    )
    const losses = [
      ...replacements,
      ...findReleaseLosses(this.project, packageJson.fields, releaseWorkflows),
    ]
    const ciWorkflow = this.ciWorkflowWriter.write({
      packageJson: packageJson.fields,
      workflows,
      replaced,
      documents: listDocuments(packageJson.fields, {
        docsHoldPackage: this.ciWorkflowWriter.holdsPackageInDocs(),
        publishesEveryFile: false,
      }),
      template: ciTemplate,
      testConfig,
    })

    if (isRefusal(ciWorkflow)) return ciWorkflow

    if (losses.some(({ path }) => !allowedPaths.includes(path)))
      return refuse(new DestructiveActionError(losses))
    const endedRelease = endRelease({
      project: this.project,
      packageJson,
      workflows: everyWorkflow,
      releaseWorkflows,
      members: this.ciWorkflowWriter.listMemberPackages(),
    })
    const files = new Map<string, string>([
      ...workflows.map(({ path, text }) => [path, useCleanInstall(text)] as const),
      [CI_WORKFLOW_PATH, ciWorkflow],
      [
        VULNERABILITY_FIX_WORKFLOW_PATH,
        usePins(vulnerabilityFixTemplate, getActionPins([...replaced, ...workflows])),
      ],
      [PACKAGE_JSON_PATH, addCiSetup(endedRelease?.packageJson ?? packageJson, version, movedTo)],
      ...(endedRelease?.manifests ?? []),
      ...(this.project.readText(NODE_VERSION_PATH) === undefined
        ? [[NODE_VERSION_PATH, `${nodeVersion}\n`] as const]
        : []),
    ])
    // One whose place mine takes is written over, not removed
    const removed = [
      ...new Set([...replacements.map(({ path }) => path), ...(endedRelease?.removed ?? [])]),
    ].filter((path) => !files.has(path))

    for (const path of removed) this.project.remove(path)

    return {
      _tag: 'SetUp',
      removed,
      written: writeProjectFiles(this.project, this.formatter, files),
      ...(endedRelease !== undefined && { left: endedRelease.left }),
    }
  }
}
