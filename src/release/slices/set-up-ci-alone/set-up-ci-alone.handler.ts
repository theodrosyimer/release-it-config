/**
 * Gives a project that is not released its CI alone, from its root: my CI workflow and my daily
 * vulnerability fix, as `project setup` writes them, and nothing of a release.
 */
import type { Executable } from '#/core/executable'
import {
  CI_WORKFLOW_PATH,
  PACKAGE_JSON_PATH,
  RELEASE_WORKFLOW_PATH,
  VULNERABILITY_FIX_WORKFLOW_PATH,
} from '#/release/contracts/project-layout'
import type { ReleaseTarget } from '#/release/contracts/release-targets'
import type { FormatterPort } from '#/release/domain/formatter.port'
import { addOwnDependency, parsePackageJson } from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import type { RepositoryPort } from '#/release/domain/repository.port'
import type { WorkspacePort } from '#/release/domain/workspace.port'
import { listDocuments } from '#/release/shared/checked-documents'
import { isWrittenBySetup } from '#/release/shared/ci-workflow'
import { CiWorkflowWriter } from '#/release/shared/ci-workflow-writer'
import { NoPackageJsonError, type ProjectSetupError } from '#/release/shared/project-setup.errors'
import { getActionPins, readProjectWorkflows, usePins } from '#/release/shared/project-workflows'
import { type Refusal, isRefusal, refuse } from '#/release/shared/refusal'
import type { TestConfigContract } from '#/release/shared/test-config-contract'
import { writeProjectFiles } from '#/release/shared/write-project-files'
import {
  DestructiveActionError,
  ProjectReleasedError,
  ReleaseOptionError,
  type SetUpCiAloneError,
} from '#/release/slices/set-up-ci-alone/set-up-ci-alone.errors'

export type SetUpCiAloneInput = {
  /** The options about a release, `--target`, `--after` and `--private`: each is refused here. */
  target?: ReleaseTarget | undefined
  after?: string | undefined
  makesPrivate?: boolean | undefined
  /** The paths `--allow-destructive` names: the project's own CI workflows mine may replace. */
  allowedPaths: ReadonlyArray<string>
  /** My CI workflow, as the package ships it. */
  ciTemplate: string
  /** My daily vulnerability fix, as the package ships it. */
  vulnerabilityFixTemplate: string
  /** The contract of the @thyi/test-config the project installs; none when it installs none. */
  testConfig: TestConfigContract | undefined
  /** This package's own version, which the project installs for its daily vulnerability fix. */
  version: string
}

export type SetUpCiAloneAnswer =
  | {
      _tag: 'SetUp'
      written: Array<string>
      /** The project's own CI workflows mine replaced. */
      removed: Array<string>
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
    ...releaseOptions
  }: SetUpCiAloneInput): SetUpCiAloneAnswer {
    const releaseOption = findReleaseOption(releaseOptions)

    if (releaseOption !== undefined) return refuse(new ReleaseOptionError(releaseOption))
    const packageJsonText = this.project.readText(PACKAGE_JSON_PATH)

    if (packageJsonText === undefined) return refuse(new NoPackageJsonError())
    const packageJson = parsePackageJson(packageJsonText)
    const everyWorkflow = readProjectWorkflows(this.project)

    if (everyWorkflow.some(({ path }) => path === RELEASE_WORKFLOW_PATH))
      return refuse(new ProjectReleasedError())
    // The project's own CI, which mine takes the place of: both would check each commit twice
    const replaced = everyWorkflow.filter(({ isCi, text }) => isCi && !isWrittenBySetup(text))
    const workflows = everyWorkflow.filter((workflow) => !replaced.includes(workflow))
    const ciWorkflow = this.ciWorkflowWriter.write({
      packageJson: packageJson.fields,
      workflows,
      documents: listDocuments(packageJson.fields, {
        docsHoldPackage: this.ciWorkflowWriter.holdsPackageInDocs(),
        publishesEveryFile: false,
      }),
      template: ciTemplate,
      testConfig,
    })

    if (isRefusal(ciWorkflow)) return ciWorkflow

    const removed = replaced.map(({ path }) => path)

    if (removed.some((path) => !allowedPaths.includes(path)))
      return refuse(new DestructiveActionError(removed))

    // Before mine is written, which may take the path of one of them
    for (const path of removed) this.project.remove(path)

    return {
      _tag: 'SetUp',
      removed,
      written: writeProjectFiles(
        this.project,
        this.formatter,
        new Map([
          [CI_WORKFLOW_PATH, ciWorkflow],
          [
            VULNERABILITY_FIX_WORKFLOW_PATH,
            usePins(vulnerabilityFixTemplate, getActionPins(workflows)),
          ],
          [PACKAGE_JSON_PATH, addOwnDependency(packageJson, version)],
        ]),
      ),
    }
  }
}
