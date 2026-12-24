/**
 * The project's CI workflow, written from my template and what the project holds: its scripts, its
 * packages, its documents. A project it cannot be written for is refused, and nothing is written.
 */
import {
  CI_WORKFLOW_PATH,
  CONTRACT_FILE_PATH,
  FITNESS_CONFIGURATION_PATH,
  PACKAGE_JSON_PATH,
} from '#/release/contracts/project-layout'
import {
  type PackageJson,
  getEntryPoints,
  hasDependency,
  hasScript,
  parsePackageJson,
} from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import type { RepositoryPort } from '#/release/domain/repository.port'
import type { WorkspacePackage, WorkspacePort } from '#/release/domain/workspace.port'
import type { Documents } from '#/release/shared/checked-documents'
import {
  createCiWorkflow,
  findMissingScripts,
  isWrittenBySetup,
} from '#/release/shared/ci-workflow'
import {
  MainWorkflowTakenError,
  MissingTestScriptsError,
  OutputOutsideDistError,
  type ProjectSetupError,
  TestConfigMissingError,
} from '#/release/shared/project-setup.errors'
import { type ProjectWorkflow, getActionPins, usePins } from '#/release/shared/project-workflows'
import { type Refusal, refuse } from '#/release/shared/refusal'
import type { TestConfigContract } from '#/release/shared/test-config-contract'

export type WriteCiWorkflowInput = {
  packageJson: PackageJson
  /** The workflows the project keeps: main.yml's action digests are kept, and one of its own there refused. */
  workflows: ReadonlyArray<ProjectWorkflow>
  /** The project's own workflows mine take the place of: it keeps their action digests. */
  replaced: ReadonlyArray<ProjectWorkflow>
  documents: Documents
  /** My CI workflow, as the package ships it. */
  template: string
  /** The contract of the @thyi/test-config the project installs; none when it installs none. */
  testConfig: TestConfigContract | undefined
}

export class CiWorkflowWriter {
  readonly project: ProjectPort
  readonly repository: RepositoryPort
  readonly workspace: WorkspacePort

  constructor(project: ProjectPort, repository: RepositoryPort, workspace: WorkspacePort) {
    this.project = project
    this.repository = repository
    this.workspace = workspace
  }

  /** The packages of the workspace, its root left out: none for a single package. */
  listMemberPackages(): Array<WorkspacePackage> {
    return this.workspace.listPackages().filter(({ path }) => path !== '.')
  }

  /** Whether `docs/` holds a package, its own or the workspace's: code, which the CI must run for. */
  holdsPackageInDocs(): boolean {
    return (
      this.project.readText(`docs/${PACKAGE_JSON_PATH}`) !== undefined ||
      this.listMemberPackages().some(({ path }) => path === 'docs' || path.startsWith('docs/'))
    )
  }

  /** The project's CI workflow, from my template and the scripts of its test-config. */
  write({
    packageJson,
    workflows,
    replaced,
    documents,
    template,
    testConfig,
  }: WriteCiWorkflowInput): string | Refusal<ProjectSetupError> {
    const ownMainWorkflow = workflows.find(
      ({ path, text }) => path === CI_WORKFLOW_PATH && !isWrittenBySetup(text),
    )

    if (ownMainWorkflow !== undefined)
      return refuse(new MainWorkflowTakenError(ownMainWorkflow.name))

    if (testConfig === undefined) return refuse(new TestConfigMissingError())
    const scripts = Object.keys(packageJson.scripts ?? {})
    const packages = this.listMemberPackages()
    const monorepo =
      packages.length === 0
        ? undefined
        : { packages, hasFitness: this.project.readText(FITNESS_CONFIGURATION_PATH) !== undefined }

    const outsideDist = hasScript(packageJson, 'build')
      ? this.findOutputOutsideDist(packageJson)
      : undefined

    if (outsideDist !== undefined) return refuse(new OutputOutsideDistError(outsideDist))
    const pinnedTemplate = usePins(
      template,
      getActionPins([...replaced, ...workflows.filter(({ path }) => path === CI_WORKFLOW_PATH)]),
    )
    const missing = findMissingScripts({ template: pinnedTemplate, testConfig, scripts, monorepo })

    return missing.length > 0
      ? refuse(new MissingTestScriptsError(missing))
      : createCiWorkflow({
          template: pinnedTemplate,
          testConfig,
          scripts,
          monorepo,
          recordsContract:
            this.project.readText(CONTRACT_FILE_PATH) !== undefined &&
            hasDependency(packageJson, '@thyi/contract'),
          documents,
        })
  }

  /**
   * An entry point the build writes outside `dist`, the one folder the CI's jobs and the release hand
   * each other, and the only one test-config's compiled tests read; none when there is none.
   */
  findOutputOutsideDist(packageJson: PackageJson): string | undefined {
    const members = this.listMemberPackages()
      .filter(({ isPrivate }) => !isPrivate)
      .flatMap(({ path }) => {
        const text = this.project.readText(`${path}/${PACKAGE_JSON_PATH}`)

        return text === undefined
          ? []
          : [{ folder: `${path}/`, packageJson: parsePackageJson(text).fields }]
      })

    return [{ folder: '', packageJson }, ...members]
      .flatMap((published) =>
        getEntryPoints(published.packageJson)
          .filter((path) => !path.startsWith('dist/'))
          .map((path) => `${published.folder}${path}`),
      )
      .find((path) => this.repository.isIgnored(path))
  }
}
