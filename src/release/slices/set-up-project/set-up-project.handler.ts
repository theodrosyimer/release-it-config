/**
 * Sets a project up, once, from its root, for its release target: writes `.release-it.json`
 * extending the shared configuration, the release workflow from the owner's template, the release
 * scripts and release-it's development dependencies in package.json, and keeps CHANGELOG.md out
 * of the project's formatter. A project that cannot release with the setup is refused before
 * anything is written.
 */
import type { Executable } from '#/core/executable'
import {
  COMMITLINT_CONFIGURATION_PATH,
  COMMIT_MESSAGE_HOOK_PATH,
  HOOKS_FOLDER,
  HUSKY_FOLDER_PATH,
  NODE_VERSION_PATH,
  OTHER_COMMITLINT_CONFIGURATION_PATHS,
  OTHER_HOOK_MANAGER_PATHS,
  OTHER_RELEASE_CONFIGURATION_PATHS,
  OXFMT_CONFIGURATION_MODULE_PATH,
  OXFMT_CONFIGURATION_PATH,
  PACKAGE_JSON_PATH,
  PRETTIER_IGNORE_PATH,
  PRE_COMMIT_HOOK_PATH,
  RELEASE_CONFIGURATION_PATH,
  RELEASE_WORKFLOW_PATH,
} from '#/release/contracts/project-layout'
import type { ReleaseTarget } from '#/release/contracts/release-targets'
import { type NpmOutcome, NpmPublisher } from '#/release/domain/npm-publisher'
import type { NpmRegistryPort } from '#/release/domain/npm-registry.port'
import {
  type GitHooksPackageChanges,
  type PackageJson,
  type ReleaseVersions,
  addReleaseSetup,
  findOtherRegistry,
  hasDependency,
  hasScript,
  parsePackageJson,
  planPackageManager,
  readTarget,
} from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import type { RepositoryPort } from '#/release/domain/repository.port'
import { type WorkspacePort, getPublishedPackageNames } from '#/release/domain/workspace.port'
import {
  addToOxfmtConfigurationModule,
  addToOxfmtIgnore,
  addToPrettierIgnore,
  getPrintWidth,
} from '#/release/slices/set-up-project/formatter-ignore'
import {
  COMMITLINT_CONFIGURATION,
  COMMIT_MESSAGE_HOOK,
  HUSKY_HOOKS_PATH,
  PRE_COMMIT_HOOK,
  getPrepareScript,
} from '#/release/slices/set-up-project/git-hooks'
import {
  type ProjectWorkflow,
  getActionPins,
  readProjectWorkflows,
  useCleanInstall,
} from '#/release/slices/set-up-project/project-workflows'
import {
  createReleaseConfiguration,
  getProjectChecks,
} from '#/release/slices/set-up-project/release-configuration'
import {
  type ReleaseWorkflowTemplates,
  createReleaseWorkflow,
} from '#/release/slices/set-up-project/release-workflow'
import {
  MissingPackageScriptError,
  NoCiWorkflowError,
  NoPackageJsonError,
  NoPackageNameError,
  NothingToPublishError,
  OtherPackageManagerError,
  OtherRegistryError,
  OtherReleaseConfigurationError,
  type SetUpProjectError,
  SeveralCiWorkflowsError,
  UnknownCiWorkflowError,
  VerdaccioTargetError,
  VersionBehindTagError,
} from '#/release/slices/set-up-project/set-up-project.errors'

export type SetUpProjectInput = {
  /** The target `--target` names; none reads it from package.json. */
  target?: ReleaseTarget | undefined
  /** The CI workflow `--after` names; none finds it. */
  after?: string | undefined
  templates: ReleaseWorkflowTemplates
  versions: ReleaseVersions
  /** Whether the owner runs it from a terminal, where npm's two-factor prompt can reach them. */
  interactive?: boolean | undefined
  /** `--git-hooks` (true) or `--no-git-hooks` (false); none keeps what the project chose before. */
  gitHooks?: boolean | undefined
}

/**
 * What the setup did on npm: an outcome of the npm target, or `Stopped` when a run for another
 * target removed the publishing a run with `--target npm` set up.
 */
export type SetUpNpmOutcome = NpmOutcome | { _tag: 'Stopped' }

/** The project's git hooks: another tool's, kept; the ones the setup wrote; or none, opted out. */
export type GitHooksOutcome =
  | { _tag: 'Kept'; place: string }
  | { _tag: 'Written'; written: Array<string>; removed: Array<string> }
  | { _tag: 'InPlace' }
  | { _tag: 'OptedOut' }

export type SetUpProjectAnswer =
  | {
      _tag: 'SetUp'
      target: ReleaseTarget
      /** The CI workflow the release runs after. */
      chainedAfter: string
      written: Array<string>
      keptChecks: Array<string>
      gitHooks: GitHooksOutcome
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
    }
  | { _tag: 'Refused'; error: SetUpProjectError }

type Refusal = { _tag: 'Refused'; error: SetUpProjectError }

/** The files git runs as hooks, every one in its hooks folder, which the setup writes executable. */
const isHook = (path: string): boolean => path.startsWith(`${HOOKS_FOLDER}/`)

const refuse = (error: SetUpProjectError): Refusal => ({ _tag: 'Refused', error })

/** A step answers a string when it goes on, so anything else it answers is its refusal. */
const isRefusal = <Value extends string>(value: Value | Refusal): value is Refusal =>
  typeof value !== 'string'

/**
 * Whether the project's release workflow publishes to npm, `pnpm publish` or, in a monorepo,
 * `pnpm -r publish`: the opt-in a first run with `--target npm` made.
 */
const isPublishingToNpm = (workflows: Array<ProjectWorkflow>): boolean =>
  workflows.some(
    (workflow) =>
      workflow.path === RELEASE_WORKFLOW_PATH &&
      /^\s*run:\s*pnpm (?:-r )?publish\b/m.test(workflow.text),
  )

const RELEASE_VERSION_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

export class SetUpProjectHandler implements Executable<SetUpProjectInput, SetUpProjectAnswer> {
  readonly project: ProjectPort
  readonly repository: RepositoryPort
  readonly workspace: WorkspacePort
  readonly npmPublisher: NpmPublisher

  constructor(
    project: ProjectPort,
    repository: RepositoryPort,
    npmRegistry: NpmRegistryPort,
    workspace: WorkspacePort,
  ) {
    this.project = project
    this.repository = repository
    this.workspace = workspace
    this.npmPublisher = new NpmPublisher(repository, npmRegistry)
  }

  execute({
    target,
    after,
    templates,
    versions,
    interactive = false,
    gitHooks: gitHooksChoice,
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

    const workflows = readProjectWorkflows(this.project)
    const releaseTarget = this.resolveTarget(packageJson, target, workflows)

    if (isRefusal(releaseTarget)) return releaseTarget

    const packageManagerPlan = planPackageManager(packageJson, versions.packageManager)

    if (packageManagerPlan._tag === 'OtherManager')
      return refuse(new OtherPackageManagerError(packageManagerPlan.packageManager))
    const movedTo = packageManagerPlan._tag === 'Move' ? packageManagerPlan.to : undefined

    const versionRefusal = this.checkVersion(packageJson)

    if (versionRefusal !== undefined) return versionRefusal

    const ciWorkflowName = this.findCiWorkflow(workflows, after)

    if (isRefusal(ciWorkflowName)) return ciWorkflowName

    // A monorepo publishes its workspace packages at one version, the root's (owner, 2026-12-10).
    const monorepoPackages =
      releaseTarget === 'npm' ? getPublishedPackageNames(this.workspace.listPackages()) : []
    const isMonorepo = monorepoPackages.length > 0
    const packageName = packageJson.name

    if (releaseTarget === 'npm' && !isMonorepo && packageJson.private === true)
      return refuse(new NothingToPublishError())

    if (releaseTarget === 'npm' && !isMonorepo && packageName === undefined)
      return refuse(new NoPackageNameError())
    const npmNames = isMonorepo ? monorepoPackages : packageName === undefined ? [] : [packageName]

    const { gitHooks, hookFiles, packageChanges } = this.planGitHooks(
      packageJson,
      versions,
      gitHooksChoice,
    )

    const nodeVersion =
      this.project.readText(NODE_VERSION_PATH) === undefined ? versions.nodeVersion : undefined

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
          templates,
          target: releaseTarget,
          ciWorkflowName,
          actionPins: getActionPins(workflows),
          hasBuildScript: hasScript(packageJson, 'build'),
          isMonorepo,
          tools: {
            oxfmt: hasDependency(packageJson, 'oxfmt'),
            oxlint: hasDependency(packageJson, 'oxlint'),
          },
        }),
      ],
      [
        PACKAGE_JSON_PATH,
        addReleaseSetup(
          projectPackageJson,
          versions,
          packageChanges,
          movedTo,
          releaseTarget === 'npm',
          this.repository.findGitHubRepository(),
        ),
      ],
      ...(nodeVersion === undefined ? [] : [[NODE_VERSION_PATH, `${nodeVersion}\n`] as const]),
      ...this.getFormatterIgnores(packageJson),
      ...hookFiles,
      ...workflows
        .filter((workflow) => workflow.path !== RELEASE_WORKFLOW_PATH)
        .map((workflow): [string, string] => [workflow.path, useCleanInstall(workflow.text)]),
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

    const written = [...files].flatMap(([path, text]) => {
      if (this.project.readText(path) === text) return []
      this.project.writeText(path, text, { executable: isHook(path) })

      return [path]
    })

    if (gitHooks._tag === 'Written')
      for (const path of gitHooks.removed) this.project.removePath(path)

    return {
      _tag: 'SetUp',
      target: releaseTarget,
      chainedAfter: ciWorkflowName,
      written,
      keptChecks,
      gitHooks,
      packageManager: movedTo,
      nodeVersion,
      monorepoPackages,
      npm:
        npmPlan !== undefined
          ? this.npmPublisher.trust(npmPlan, firstFailure)
          : isPublishingToNpm(workflows)
            ? { _tag: 'Stopped' }
            : undefined,
    }
  }

  /**
   * The target `--target` names; else npm when the project's release workflow already publishes
   * there (the opt-in a first run made); else what package.json tells, which is never npm.
   */
  resolveTarget(
    packageJson: PackageJson,
    named: ReleaseTarget | undefined,
    workflows: Array<ProjectWorkflow>,
  ): ReleaseTarget | Refusal {
    const target = named ?? (isPublishingToNpm(workflows) ? 'npm' : readTarget(packageJson))

    if (target === 'verdaccio') return refuse(new VerdaccioTargetError())

    if (target === 'vscode-marketplace' && !hasScript(packageJson, 'package'))
      return refuse(new MissingPackageScriptError())
    const otherRegistry = target === 'npm' ? findOtherRegistry(packageJson) : undefined

    if (otherRegistry !== undefined) return refuse(new OtherRegistryError(otherRegistry))

    return target
  }

  /**
   * The project's git hooks: none when it opted out (`--no-git-hooks`, or a run before that did,
   * until `--git-hooks`); another tool's, kept; else git's own hooks folder, each file written when
   * the project lacks it, husky's hooks moved there as written and husky removed, with what they
   * need in package.json.
   */
  planGitHooks(
    packageJson: PackageJson,
    versions: ReleaseVersions,
    choice: boolean | undefined,
  ): {
    gitHooks: GitHooksOutcome
    hookFiles: Array<[string, string]>
    packageChanges: GitHooksPackageChanges
  } {
    const unchanged = { prepare: undefined, devDependencies: {}, removedDevDependencies: [] }
    const optedIn = choice ?? packageJson['release-it-config']?.gitHooks !== false

    if (!optedIn)
      return {
        gitHooks: { _tag: 'OptedOut' },
        hookFiles: [],
        packageChanges: { ...unchanged, optedOut: true },
      }
    const optedOut = choice === true ? false : undefined
    const otherManager = this.findOtherHookManager(packageJson)

    if (otherManager !== undefined)
      return {
        gitHooks: { _tag: 'Kept', place: otherManager },
        hookFiles: [],
        packageChanges: { ...unchanged, optedOut },
      }
    const hasCommitlintConfiguration = [
      COMMITLINT_CONFIGURATION_PATH,
      ...OTHER_COMMITLINT_CONFIGURATION_PATHS,
    ].some((path) => this.project.readText(path) !== undefined)
    // Husky's hooks, which the setup wrote before, move to git's hooks folder as written.
    const huskyHooks = this.project
      .listFiles(HUSKY_FOLDER_PATH)
      .map((name): [string, string] => [
        `${HOOKS_FOLDER}/${name}`,
        this.project.readText(`${HUSKY_FOLDER_PATH}/${name}`) ?? '',
      ])
    const onHusky = huskyHooks.length > 0 || this.repository.findHooksPath() === HUSKY_HOOKS_PATH
    const candidates: Array<[string, string]> = [
      ...huskyHooks,
      [PRE_COMMIT_HOOK_PATH, PRE_COMMIT_HOOK],
      [COMMIT_MESSAGE_HOOK_PATH, COMMIT_MESSAGE_HOOK],
    ]

    if (!hasCommitlintConfiguration)
      candidates.push([COMMITLINT_CONFIGURATION_PATH, COMMITLINT_CONFIGURATION])
    const hookFiles = candidates.filter(
      ([path], index) =>
        this.project.readText(path) === undefined &&
        candidates.findIndex(([other]) => other === path) === index,
    )
    const removed = onHusky ? [HUSKY_FOLDER_PATH] : []

    return {
      gitHooks:
        hookFiles.length > 0 || removed.length > 0
          ? { _tag: 'Written', written: hookFiles.map(([path]) => path), removed }
          : { _tag: 'InPlace' },
      hookFiles,
      packageChanges: {
        prepare: getPrepareScript(packageJson.scripts?.['prepare']),
        devDependencies: { '@commitlint/cli': versions.commitlintCli },
        removedDevDependencies: ['husky'],
        optedOut,
      },
    }
  }

  /** Another tool that manages the project's git hooks, by where it shows, or none. */
  findOtherHookManager(packageJson: PackageJson): string | undefined {
    const hooksPath = this.repository.findHooksPath()

    if (hooksPath !== undefined && hooksPath !== HUSKY_HOOKS_PATH && hooksPath !== HOOKS_FOLDER)
      return `git's core.hooksPath (${hooksPath})`
    const file = OTHER_HOOK_MANAGER_PATHS.find((path) => this.project.readText(path) !== undefined)

    if (file !== undefined) return file

    if (packageJson['simple-git-hooks'] !== undefined) return "package.json's simple-git-hooks"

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

  findCiWorkflow(workflows: Array<ProjectWorkflow>, after: string | undefined): string | Refusal {
    if (after !== undefined) {
      const named = workflows.find((workflow) => workflow.name === after)

      if (named === undefined)
        return refuse(
          new UnknownCiWorkflowError(
            after,
            workflows.map((workflow) => workflow.name),
          ),
        )

      return named.name
    }
    const ciWorkflows = workflows.filter((workflow) => workflow.isCi)
    const [only, ...others] = ciWorkflows

    if (only === undefined) return refuse(new NoCiWorkflowError())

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
