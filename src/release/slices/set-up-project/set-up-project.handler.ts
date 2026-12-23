/**
 * Sets a project up, once, from its root, for its release target: writes `.release-it.json`
 * extending the shared configuration, the release workflow from the owner's template, the release
 * scripts and release-it's development dependencies in package.json, and keeps CHANGELOG.md out
 * of the project's formatter. A project that cannot release with the setup is refused before
 * anything is written.
 */
import type { Executable } from '#/core/executable'
import {
  CI_WORKFLOW_PATH,
  CONTRACT_FILE_PATH,
  FITNESS_CONFIGURATION_PATH,
  NODE_VERSION_PATH,
  OTHER_RELEASE_CONFIGURATION_PATHS,
  OXFMT_CONFIGURATION_MODULE_PATH,
  OXFMT_CONFIGURATION_PATH,
  PACKAGE_JSON_PATH,
  PRETTIER_IGNORE_PATH,
  RELEASE_CONFIGURATION_PATH,
  RELEASE_WORKFLOW_PATH,
  VULNERABILITY_FIX_WORKFLOW_PATH,
} from '#/release/contracts/project-layout'
import {
  GITHUB_PACKAGES_REGISTRY_URL,
  type ReleaseTarget,
} from '#/release/contracts/release-targets'
import type { FormatterPort } from '#/release/domain/formatter.port'
import { type NpmOutcome, NpmPublisher } from '#/release/domain/npm-publisher'
import type { NpmRegistryPort } from '#/release/domain/npm-registry.port'
import {
  type PackageJson,
  type ReleaseVersions,
  addReleaseSetup,
  findOtherRegistry,
  getEntryPoints,
  hasDependency,
  hasScript,
  isPlainPath,
  nameGithubPackagesRegistry,
  parsePackageJson,
  planPackageManager,
  readTarget,
} from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import type { RepositoryPort } from '#/release/domain/repository.port'
import {
  type WorkspacePackage,
  type WorkspacePort,
  getPublishedPackageNames,
} from '#/release/domain/workspace.port'
import {
  type Documents,
  NO_DOCUMENTS,
  listDocuments,
} from '#/release/slices/set-up-project/checked-documents'
import {
  CI_WORKFLOW_NAME,
  createCiWorkflow,
  findMissingScripts,
  isWrittenBySetup,
} from '#/release/slices/set-up-project/ci-workflow'
import {
  addToOxfmtConfigurationModule,
  addToOxfmtIgnore,
  addToPrettierIgnore,
  getPrintWidth,
} from '#/release/slices/set-up-project/formatter-ignore'
import {
  type PrivateOutcome,
  applyPrivate,
  planPrivate,
} from '#/release/slices/set-up-project/private-field'
import {
  type ProjectWorkflow,
  getActionPins,
  readProjectWorkflows,
  useCleanInstall,
  usePins,
} from '#/release/slices/set-up-project/project-workflows'
import {
  createReleaseConfiguration,
  getProjectChecks,
} from '#/release/slices/set-up-project/release-configuration'
import { createReleaseWorkflow } from '#/release/slices/set-up-project/release-workflow'
import {
  CheckedDocumentInvalidError,
  MainWorkflowTakenError,
  MissingPackageScriptError,
  MissingTestScriptsError,
  NoGithubRepositoryError,
  NoPackageJsonError,
  NoPackageNameError,
  NothingToPublishError,
  OtherPackageManagerError,
  OtherRegistryError,
  OtherReleaseConfigurationError,
  OutputOutsideDistError,
  PackageScopeError,
  PrivateRefusedError,
  type SetUpProjectError,
  SeveralCiWorkflowsError,
  TargetMissingError,
  TestConfigMissingError,
  UnknownCiWorkflowError,
  VerdaccioTargetError,
  VersionBehindTagError,
} from '#/release/slices/set-up-project/set-up-project.errors'
import type { TestConfigContract } from '#/release/slices/set-up-project/test-config-contract'

export type SetUpProjectInput = {
  /** The target `--target` names; none reads it from package.json. */
  target?: ReleaseTarget | undefined
  /** The CI workflow `--after` names; none finds it. */
  after?: string | undefined
  /** Whether `--private` asks for a private package.json. */
  makesPrivate?: boolean | undefined
  /** My release workflow, as the package ships it. */
  template: string
  /** My CI workflow, as the package ships it: written for a single package with none. */
  ciTemplate: string
  /** My daily vulnerability fix, as the package ships it: written where the CI it starts is. */
  vulnerabilityFixTemplate: string
  /** The contract of the @thyi/test-config the project installs; none when it installs none. */
  testConfig: TestConfigContract | undefined
  versions: ReleaseVersions
  /** Whether the owner runs it from a terminal, where npm's two-factor prompt can reach them. */
  interactive?: boolean | undefined
}

/**
 * What the setup did on npm: an outcome of the npm target, or `Stopped` when a run for another
 * target removed the publishing a run with `--target npm` set up.
 */
export type SetUpNpmOutcome = NpmOutcome | { _tag: 'Stopped' }

export type SetUpProjectAnswer =
  | {
      _tag: 'SetUp'
      target: ReleaseTarget
      /** The CI workflow the release runs after. */
      chainedAfter: string
      written: Array<string>
      keptChecks: Array<string>
      /** The pnpm `packageManager` moved to; none when the project kept its own. */
      packageManager: string | undefined
      /** The Node version `.nvmrc` was written with; none when the project kept its own. */
      nodeVersion: string | undefined
      /** In a monorepo opted in to npm, the workspace packages it publishes, at one version; else none. */
      monorepoPackages: Array<string>
      /**
       * What it did on npm: done on the run that opts in, or while npm does not hold the package,
       * never again after; `Stopped` when this run stopped publishing there; else none.
       */
      npm: SetUpNpmOutcome | undefined
      /** What it did with package.json's `private`; none when it left it with nothing to say. */
      privateField: PrivateOutcome | undefined
    }
  | { _tag: 'Refused'; error: SetUpProjectError }

type Refusal = { _tag: 'Refused'; error: SetUpProjectError }

const refuse = (error: SetUpProjectError): Refusal => ({ _tag: 'Refused', error })

/** A step answers a string, or nothing, when it goes on: an object is its refusal. */
const isRefusal = <Value extends string | undefined>(value: Value | Refusal): value is Refusal =>
  typeof value === 'object'

/**
 * Whether the project's release workflow publishes to npm, `pnpm publish` or, in a monorepo,
 * `pnpm -r publish`: the opt-in a first run with `--target npm` made.
 */
// Where the project's release workflow publishes today: GitHub Packages when it names its
// registry, npm otherwise; nowhere when it runs no publish
const findPublishingTarget = (
  workflows: Array<ProjectWorkflow>,
): 'npm' | 'github-packages' | undefined => {
  const release = workflows.find(
    (workflow) =>
      workflow.path === RELEASE_WORKFLOW_PATH &&
      /^\s*(?:run:\s*)?pnpm (?:-r )?publish\b/m.test(workflow.text),
  )

  if (release === undefined) return undefined

  return release.text.includes(GITHUB_PACKAGES_REGISTRY_URL) ? 'github-packages' : 'npm'
}

const isPublishingToNpm = (workflows: Array<ProjectWorkflow>): boolean =>
  findPublishingTarget(workflows) === 'npm'

const RELEASE_VERSION_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

export class SetUpProjectHandler implements Executable<SetUpProjectInput, SetUpProjectAnswer> {
  readonly project: ProjectPort
  readonly repository: RepositoryPort
  readonly workspace: WorkspacePort
  readonly formatter: FormatterPort
  readonly npmPublisher: NpmPublisher

  constructor(
    project: ProjectPort,
    repository: RepositoryPort,
    npmRegistry: NpmRegistryPort,
    workspace: WorkspacePort,
    formatter: FormatterPort,
  ) {
    this.project = project
    this.repository = repository
    this.workspace = workspace
    this.formatter = formatter
    this.npmPublisher = new NpmPublisher(repository, npmRegistry)
  }

  execute({
    target,
    after,
    makesPrivate = false,
    template,
    ciTemplate,
    vulnerabilityFixTemplate,
    testConfig,
    versions,
    interactive = false,
  }: SetUpProjectInput): SetUpProjectAnswer {
    const packageJsonText = this.project.readText(PACKAGE_JSON_PATH)

    if (packageJsonText === undefined) return refuse(new NoPackageJsonError())
    const projectPackageJson = parsePackageJson(packageJsonText)
    const packageJson = projectPackageJson.fields

    if (packageJson['release-it'] !== undefined)
      return refuse(new OtherReleaseConfigurationError("package.json's release-it key"))
    const otherConfiguration = OTHER_RELEASE_CONFIGURATION_PATHS.find(
      (path) => this.project.readText(path) !== undefined,
    )

    if (otherConfiguration !== undefined)
      return refuse(new OtherReleaseConfigurationError(otherConfiguration))

    const invalidDocument = packageJson['release-it-config']?.checkedDocuments?.find(
      (entry) => !isPlainPath(entry),
    )

    if (invalidDocument !== undefined)
      return refuse(new CheckedDocumentInvalidError(invalidDocument))

    const workflows = readProjectWorkflows(this.project)
    const releaseTarget = this.resolveTarget(packageJson, target, workflows)

    if (isRefusal(releaseTarget)) return releaseTarget

    const privateRefusal = makesPrivate ? this.checkPrivate(releaseTarget) : undefined

    if (privateRefusal !== undefined) return privateRefusal

    const packageManagerPlan = planPackageManager(packageJson, versions.packageManager)

    if (packageManagerPlan._tag === 'OtherManager')
      return refuse(new OtherPackageManagerError(packageManagerPlan.packageManager))
    const movedTo = packageManagerPlan._tag === 'Move' ? packageManagerPlan.to : undefined

    const versionRefusal = this.checkVersion(packageJson)

    if (versionRefusal !== undefined) return versionRefusal

    const foundCiWorkflow = this.findCiWorkflow(workflows, after)

    if (isRefusal(foundCiWorkflow)) return foundCiWorkflow
    const ownMainWorkflow = workflows.find(
      ({ path, text }) => path === CI_WORKFLOW_PATH && !isWrittenBySetup(text),
    )

    if (foundCiWorkflow === undefined && ownMainWorkflow !== undefined)
      return refuse(new MainWorkflowTakenError(ownMainWorkflow.name))
    const documents = listDocuments(packageJson, {
      docsHoldPackage: this.holdsPackageInDocs(),
      // The setup gives a package its files field only when it names an entry point; a monorepo
      // publishes its packages, never its root
      publishesEveryFile:
        releaseTarget !== 'github-release' &&
        packageJson.files === undefined &&
        getEntryPoints(packageJson).length === 0 &&
        this.listMemberPackages().length === 0,
    })
    const writtenCiWorkflow =
      foundCiWorkflow === undefined
        ? this.writeCiWorkflow(
            packageJson,
            documents,
            usePins(
              ciTemplate,
              getActionPins(workflows.filter(({ path }) => path === CI_WORKFLOW_PATH)),
            ),
            testConfig,
          )
        : undefined

    if (isRefusal(writtenCiWorkflow)) return writtenCiWorkflow
    const ciWorkflowName = foundCiWorkflow ?? CI_WORKFLOW_NAME

    // A monorepo publishes its workspace packages at one version, the root's (owner, 2026-12-10).
    const publishes = releaseTarget === 'npm' || releaseTarget === 'github-packages'
    const monorepoPackages = publishes
      ? getPublishedPackageNames(this.workspace.listPackages())
      : []
    const isMonorepo = monorepoPackages.length > 0
    const packageName = packageJson.name

    if (releaseTarget === 'npm' && !isMonorepo && packageName === undefined)
      return refuse(new NoPackageNameError())
    const npmNames = isMonorepo ? monorepoPackages : packageName === undefined ? [] : [packageName]

    const nodeVersion =
      this.project.readText(NODE_VERSION_PATH) === undefined ? versions.nodeVersion : undefined

    // In a monorepo, each package's `private` says whether it is published: never the setup's to change
    const privateField =
      this.listMemberPackages().length > 0
        ? undefined
        : planPrivate({
            isPrivate: packageJson.private === true,
            publishes,
            published: findPublishingTarget(workflows) !== undefined,
            makesPrivate,
          })

    const releaseConfigurationText = this.project.readText(RELEASE_CONFIGURATION_PATH)
    const keptChecks = getProjectChecks(releaseConfigurationText)
    const files = new Map<string, string>([
      [
        RELEASE_CONFIGURATION_PATH,
        createReleaseConfiguration({
          target: releaseTarget,
          releaseItMajor: versions.releaseIt.replace(/\..*$/, ''),
          projectChecks: keptChecks,
          isMonorepo,
          printWidth: getPrintWidth(this.project.readText(OXFMT_CONFIGURATION_PATH)),
        }),
      ],
      [
        RELEASE_WORKFLOW_PATH,
        createReleaseWorkflow({
          template,
          target: releaseTarget,
          ciWorkflowName,
          actionPins: getActionPins(workflows),
          hasBuildScript: hasScript(packageJson, 'build'),
          downloadsCompiledOutput:
            writtenCiWorkflow !== undefined && hasScript(packageJson, 'build'),
          isArchived: this.listMemberPackages().length > 0,
          isMonorepo,
          // A CI of the project's own runs for every push: the release then takes its commit alone
          documents: writtenCiWorkflow === undefined ? NO_DOCUMENTS : documents,
        }),
      ],
      ...(writtenCiWorkflow === undefined ? [] : [[CI_WORKFLOW_PATH, writtenCiWorkflow] as const]),
      [
        PACKAGE_JSON_PATH,
        addReleaseSetup(
          applyPrivate(projectPackageJson, privateField),
          versions,
          movedTo,
          releaseTarget === 'npm' || releaseTarget === 'github-packages'
            ? releaseTarget
            : undefined,
          this.repository.findGitHubRepository(),
        ),
      ],
      ...(nodeVersion === undefined ? [] : [[NODE_VERSION_PATH, `${nodeVersion}\n`] as const]),
      ...(releaseTarget === 'github-packages' && isMonorepo
        ? this.workspace
            .listPackages()
            .filter(({ path, isPrivate }) => path !== '.' && !isPrivate)
            .flatMap(({ path }): Array<[string, string]> => {
              const manifestPath = `${path}/${PACKAGE_JSON_PATH}`
              const text = this.project.readText(manifestPath)

              return text === undefined
                ? []
                : [[manifestPath, nameGithubPackagesRegistry(parsePackageJson(text))]]
            })
        : []),
      ...this.getFormatterIgnores(packageJson),
      ...workflows
        .filter(
          (workflow) => workflow.path !== RELEASE_WORKFLOW_PATH && !isWrittenBySetup(workflow.text),
        )
        .map((workflow): [string, string] => [workflow.path, useCleanInstall(workflow.text)]),
      ...(writtenCiWorkflow === undefined
        ? []
        : [
            [
              VULNERABILITY_FIX_WORKFLOW_PATH,
              usePins(vulnerabilityFixTemplate, getActionPins(workflows)),
            ] as const,
          ]),
    ])

    const npmPlan =
      releaseTarget === 'npm'
        ? this.npmPublisher.plan(
            { names: npmNames, version: packageJson.version ?? '', isMonorepo },
            isPublishingToNpm(workflows),
            interactive,
          )
        : undefined
    const firstFailure =
      npmPlan === undefined
        ? undefined
        : this.npmPublisher.signInAndPublish(npmPlan, hasScript(packageJson, 'build'), isMonorepo)

    const written = [...files].flatMap(([path, printed]) => {
      const text = this.formatter.format(path, printed)

      if (this.project.readText(path) === text) return []
      this.project.writeText(path, text)

      return [path]
    })

    return {
      _tag: 'SetUp',
      target: releaseTarget,
      chainedAfter: ciWorkflowName,
      written,
      keptChecks,
      packageManager: movedTo,
      nodeVersion,
      monorepoPackages,
      npm:
        npmPlan !== undefined
          ? this.npmPublisher.trust(npmPlan, firstFailure)
          : isPublishingToNpm(workflows)
            ? { _tag: 'Stopped' }
            : undefined,
      privateField,
    }
  }

  /**
   * The target `--target` names; else what package.json tells, which never publishes: a project
   * whose release workflow publishes today is refused until --target names what to do.
   */
  resolveTarget(
    packageJson: PackageJson,
    named: ReleaseTarget | undefined,
    workflows: Array<ProjectWorkflow>,
  ): ReleaseTarget | Refusal {
    // Publishing is named on every run: one with no --target never stops it unseen (owner,
    // 2026-12-21)
    const publishing = findPublishingTarget(workflows)

    if (named === undefined && publishing !== undefined)
      return refuse(new TargetMissingError(publishing))
    const target = named ?? readTarget(packageJson)

    if (
      (target === 'npm' || target === 'github-packages') &&
      packageJson.private === true &&
      this.listMemberPackages().length > 0 &&
      getPublishedPackageNames(this.workspace.listPackages()).length === 0
    )
      return refuse(new NothingToPublishError(target))

    if (target === 'github-packages') {
      const repository = this.repository.findGitHubRepository()

      if (repository === undefined) return refuse(new NoGithubRepositoryError())
      const owner = repository.substring(0, repository.indexOf('/'))
      const published = getPublishedPackageNames(this.workspace.listPackages())
      const names = published.length > 0 ? published : [packageJson.name ?? '']
      const unscoped = names.find((name) => !name.startsWith(`@${owner}/`))

      if (unscoped !== undefined)
        return refuse(
          new PackageScopeError(
            unscoped,
            `@${owner}/${unscoped.substring(unscoped.indexOf('/') + 1)}`,
          ),
        )
    }

    if (target === 'verdaccio') return refuse(new VerdaccioTargetError())

    if (target === 'vscode-marketplace' && !hasScript(packageJson, 'package'))
      return refuse(new MissingPackageScriptError())
    const otherRegistry = target === 'npm' ? findOtherRegistry(packageJson) : undefined

    if (otherRegistry !== undefined) return refuse(new OtherRegistryError(otherRegistry))

    return target
  }

  /** What `--private` cannot go with: a target that publishes, or a monorepo. */
  checkPrivate(target: ReleaseTarget): Refusal | undefined {
    if (target === 'npm' || target === 'github-packages')
      return refuse(
        new PrivateRefusedError({
          problem: `--private contradicts --target ${target}: a registry takes no private package`,
          fix: 'run the setup again without --private, or with --target github-release',
        }),
      )

    if (this.listMemberPackages().length > 0)
      return refuse(
        new PrivateRefusedError({
          problem:
            "--private is for a single package: in a monorepo, each package's private says whether it is published",
          fix: "run the setup again without --private, and write private in the package's own package.json",
        }),
      )

    return undefined
  }

  /** release-it starts from package.json's version: it must be the latest tag's. */
  checkVersion(packageJson: PackageJson): Refusal | undefined {
    const tag = this.repository.findLatestTag()
    const tagVersion = tag === undefined ? undefined : RELEASE_VERSION_PATTERN.exec(tag)?.[1]

    if (tag === undefined || tagVersion === undefined) return undefined
    const version = packageJson.version ?? 'none'

    if (version === tagVersion) return undefined

    return refuse(new VersionBehindTagError(version, tag))
  }

  /** The packages of the workspace, its root left out: none for a single package. */
  listMemberPackages(): Array<WorkspacePackage> {
    return this.workspace.listPackages().filter(({ path }) => path !== '.')
  }

  /** The project's CI workflow, from my template and the scripts of its test-config. */
  writeCiWorkflow(
    packageJson: PackageJson,
    documents: Documents,
    template: string,
    testConfig: TestConfigContract | undefined,
  ): string | Refusal {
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
    const missing = findMissingScripts({ template, testConfig, scripts, monorepo })

    return missing.length > 0
      ? refuse(new MissingTestScriptsError(missing))
      : createCiWorkflow({
          template,
          testConfig,
          scripts,
          monorepo,
          recordsContract:
            this.project.readText(CONTRACT_FILE_PATH) !== undefined &&
            hasDependency(packageJson, '@thyi/contract'),
          documents,
        })
  }

  /** Whether `docs/` holds a package, its own or the workspace's: code, which the CI must run for. */
  holdsPackageInDocs(): boolean {
    return (
      this.project.readText(`docs/${PACKAGE_JSON_PATH}`) !== undefined ||
      this.listMemberPackages().some(({ path }) => path === 'docs' || path.startsWith('docs/'))
    )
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

  /** The CI workflow the release runs after; none for a project that has none. */
  findCiWorkflow(
    workflows: Array<ProjectWorkflow>,
    after: string | undefined,
  ): string | undefined | Refusal {
    if (after !== undefined) {
      const named = workflows.find((workflow) => workflow.name === after)

      if (named === undefined)
        return refuse(
          new UnknownCiWorkflowError(
            after,
            workflows.map((workflow) => workflow.name),
          ),
        )

      // Mine, named or not: the setup writes it again, and the release reads its documents
      return isWrittenBySetup(named.text) ? undefined : named.name
    }
    const ciWorkflows = workflows.filter(
      (workflow) => workflow.isCi && !isWrittenBySetup(workflow.text),
    )
    const [only, ...others] = ciWorkflows

    if (only === undefined) return undefined

    if (others.length > 0)
      return refuse(new SeveralCiWorkflowsError(ciWorkflows.map((workflow) => workflow.name)))

    return only.name
  }

  getFormatterIgnores(packageJson: PackageJson): Array<[string, string]> {
    const ignores: Array<[string, string]> = []
    const oxfmtConfiguration = this.project.readText(OXFMT_CONFIGURATION_PATH)

    if (oxfmtConfiguration !== undefined)
      ignores.push([OXFMT_CONFIGURATION_PATH, addToOxfmtIgnore(oxfmtConfiguration)])
    const oxfmtConfigurationModule = this.project.readText(OXFMT_CONFIGURATION_MODULE_PATH)

    if (oxfmtConfigurationModule !== undefined)
      ignores.push([
        OXFMT_CONFIGURATION_MODULE_PATH,
        addToOxfmtConfigurationModule(oxfmtConfigurationModule),
      ])
    const prettierIgnore = this.project.readText(PRETTIER_IGNORE_PATH)
    // prettier among the dependencies of a project oxfmt formats is a library it uses, never its
    // formatter: oxfmt's configuration already keeps CHANGELOG.md out.
    const formatsWithOxfmt =
      oxfmtConfiguration !== undefined || oxfmtConfigurationModule !== undefined

    if (
      prettierIgnore !== undefined ||
      (hasDependency(packageJson, 'prettier') && !formatsWithOxfmt)
    )
      ignores.push([PRETTIER_IGNORE_PATH, addToPrettierIgnore(prettierIgnore)])

    return ignores
  }
}
