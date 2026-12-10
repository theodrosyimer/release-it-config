/**
 * Sets a project up, once, from its root, for its release target: writes `.release-it.json`
 * extending the shared configuration, the release workflow from the owner's template, the release
 * scripts and release-it's development dependencies in package.json, and keeps CHANGELOG.md out
 * of the project's formatter. A project that cannot release with the setup is refused before
 * anything is written.
 */
import type { Executable } from "#/core/executable";
import {
  OTHER_PRE_COMMIT_HOOK_PATHS,
  OTHER_RELEASE_CONFIGURATION_PATHS,
  NODE_VERSION_PATH,
  OXFMT_CONFIGURATION_PATH,
  PACKAGE_JSON_PATH,
  PRE_COMMIT_HOOK_PATH,
  PRETTIER_IGNORE_PATH,
  RELEASE_CONFIGURATION_PATH,
  RELEASE_WORKFLOW_PATH,
} from "#/release/contracts/project-layout";
import type { ReleaseTarget } from "#/release/contracts/release-targets";
import {
  addToOxfmtIgnore,
  addToPrettierIgnore,
  getPrintWidth,
} from "#/release/slices/set-up-project/formatter-ignore";
import {
  addReleaseSetup,
  findOtherRegistry,
  hasDependency,
  hasScript,
  parsePackageJson,
  planPackageManager,
  readTarget,
  type PackageJson,
  type ReleaseVersions,
} from "#/release/domain/package-json";
import type { NpmRegistryPort } from "#/release/domain/npm-registry.port";
import { NpmPublisher, type NpmOutcome } from "#/release/domain/npm-publisher";
import {
  createPreCommitHook,
  getCiChecks,
  getPrepareScript,
} from "#/release/slices/set-up-project/pre-commit-hook";
import type { ProjectPort } from "#/release/domain/project.port";
import {
  getActionPins,
  readProjectWorkflows,
  useCleanInstall,
  type ProjectWorkflow,
} from "#/release/slices/set-up-project/project-workflows";
import {
  createReleaseConfiguration,
  getProjectChecks,
} from "#/release/slices/set-up-project/release-configuration";
import {
  createReleaseWorkflow,
  type ReleaseWorkflowTemplates,
} from "#/release/slices/set-up-project/release-workflow";
import type { RepositoryPort } from "#/release/domain/repository.port";
import { getPublishedPackageNames, type WorkspacePort } from "#/release/domain/workspace.port";
import {
  MissingPackageScriptError,
  NoCiWorkflowError,
  NoPackageJsonError,
  NoPackageNameError,
  NothingToPublishError,
  OtherRegistryError,
  OtherPackageManagerError,
  OtherReleaseConfigurationError,
  SeveralCiWorkflowsError,
  UnknownCiWorkflowError,
  VerdaccioTargetError,
  VersionBehindTagError,
  type SetUpProjectError,
} from "#/release/slices/set-up-project/set-up-project.errors";

export type SetUpProjectInput = {
  /** The target `--target` names; none reads it from package.json. */
  target?: ReleaseTarget | undefined;
  /** The CI workflow `--after` names; none finds it. */
  after?: string | undefined;
  templates: ReleaseWorkflowTemplates;
  versions: ReleaseVersions;
  /** Whether the owner runs it from a terminal, where npm's two-factor prompt can reach them. */
  interactive?: boolean | undefined;
};

/** The project's pre-commit hook: the one it had, the one the setup wrote, or none. */
export type PreCommitHookOutcome =
  | { _tag: "Kept"; place: string }
  | { _tag: "Written"; checks: string[] }
  | { _tag: "NoCiChecks" };

export type SetUpProjectAnswer =
  | {
      _tag: "SetUp";
      target: ReleaseTarget;
      /** The CI workflow the release runs after. */
      chainedAfter: string;
      written: string[];
      keptChecks: string[];
      preCommitHook: PreCommitHookOutcome;
      /** The pnpm `packageManager` moved to; none when the project kept its own. */
      packageManager: string | undefined;
      /** The Node version `.nvmrc` was written with; none when the project kept its own. */
      nodeVersion: string | undefined;
      /** In a monorepo opted in to npm, the workspace packages it publishes, at one version; else none. */
      monorepoPackages: string[];
      /**
       * What it did on npm, none for a target other than npm: done on the run that opts in, or
       * while npm does not hold the package, never again after.
       */
      npm: NpmOutcome | undefined;
    }
  | { _tag: "Refused"; error: SetUpProjectError };

type Refusal = { _tag: "Refused"; error: SetUpProjectError };

const refuse = (error: SetUpProjectError): Refusal => ({ _tag: "Refused", error });

const isRefusal = <Value>(value: Value | Refusal): value is Refusal =>
  typeof value === "object" && value !== null && "_tag" in value && value._tag === "Refused";

/**
 * Whether the project's release workflow publishes to npm, `pnpm publish` or, in a monorepo,
 * `pnpm -r publish`: the opt-in a first run with `--target npm` made.
 */
const isPublishingToNpm = (workflows: ProjectWorkflow[]): boolean =>
  workflows.some(
    (workflow) =>
      workflow.path === RELEASE_WORKFLOW_PATH &&
      /^\s*run:\s*pnpm (?:-r )?publish\b/m.test(workflow.text),
  );

const RELEASE_VERSION_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

export class SetUpProjectHandler implements Executable<SetUpProjectInput, SetUpProjectAnswer> {
  readonly project: ProjectPort;
  readonly repository: RepositoryPort;
  readonly workspace: WorkspacePort;
  readonly npmPublisher: NpmPublisher;

  constructor(
    project: ProjectPort,
    repository: RepositoryPort,
    npmRegistry: NpmRegistryPort,
    workspace: WorkspacePort,
  ) {
    this.project = project;
    this.repository = repository;
    this.workspace = workspace;
    this.npmPublisher = new NpmPublisher(repository, npmRegistry);
  }

  execute({
    target,
    after,
    templates,
    versions,
    interactive = false,
  }: SetUpProjectInput): SetUpProjectAnswer {
    const packageJsonText = this.project.readText(PACKAGE_JSON_PATH);
    if (packageJsonText === undefined) return refuse(new NoPackageJsonError());
    const projectPackageJson = parsePackageJson(packageJsonText);
    const packageJson = projectPackageJson.fields;

    if (packageJson["release-it"] !== undefined)
      return refuse(new OtherReleaseConfigurationError("package.json's release-it key"));
    const otherConfiguration = OTHER_RELEASE_CONFIGURATION_PATHS.find(
      (path) => this.project.readText(path) !== undefined,
    );
    if (otherConfiguration !== undefined)
      return refuse(new OtherReleaseConfigurationError(otherConfiguration));

    const workflows = readProjectWorkflows(this.project);
    const releaseTarget = this.resolveTarget(packageJson, target, workflows);
    if (isRefusal(releaseTarget)) return releaseTarget;

    const packageManagerPlan = planPackageManager(packageJson, versions.packageManager);
    if (packageManagerPlan._tag === "OtherManager")
      return refuse(new OtherPackageManagerError(packageManagerPlan.packageManager));
    const movedTo = packageManagerPlan._tag === "Move" ? packageManagerPlan.to : undefined;

    const versionRefusal = this.checkVersion(packageJson);
    if (versionRefusal !== undefined) return versionRefusal;

    const ciWorkflowName = this.findCiWorkflow(workflows, after);
    if (isRefusal(ciWorkflowName)) return ciWorkflowName;

    // A monorepo publishes its workspace packages at one version, the root's (owner, 2026-12-10).
    const monorepoPackages =
      releaseTarget === "npm" ? getPublishedPackageNames(this.workspace.listPackages()) : [];
    const isMonorepo = monorepoPackages.length > 0;
    const packageName = packageJson.name;
    if (releaseTarget === "npm" && !isMonorepo && packageJson.private === true)
      return refuse(new NothingToPublishError());
    if (releaseTarget === "npm" && !isMonorepo && packageName === undefined)
      return refuse(new NoPackageNameError());
    const npmNames = isMonorepo ? monorepoPackages : packageName === undefined ? [] : [packageName];

    const ciWorkflow = workflows.find((workflow) => workflow.name === ciWorkflowName);
    const preCommitHook = this.planPreCommitHook(packageJson, ciWorkflow);
    const hookFiles: [string, string][] =
      preCommitHook._tag === "Written" && ciWorkflow !== undefined
        ? [[PRE_COMMIT_HOOK_PATH, createPreCommitHook(ciWorkflow.name, preCommitHook.checks)]]
        : [];
    const prepare =
      preCommitHook._tag === "Written"
        ? getPrepareScript(packageJson.scripts?.["prepare"])
        : undefined;

    const nodeVersion =
      this.project.readText(NODE_VERSION_PATH) === undefined ? versions.nodeVersion : undefined;

    const releaseConfigurationText = this.project.readText(RELEASE_CONFIGURATION_PATH);
    const keptChecks = getProjectChecks(releaseConfigurationText);
    const files = new Map<string, string>([
      [
        RELEASE_CONFIGURATION_PATH,
        createReleaseConfiguration({
          target: releaseTarget,
          releaseItMajor: versions.releaseIt.replace(/\..*$/, ""),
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
          hasBuildScript: hasScript(packageJson, "build"),
          isMonorepo,
          tools: {
            oxfmt: hasDependency(packageJson, "oxfmt"),
            oxlint: hasDependency(packageJson, "oxlint"),
          },
        }),
      ],
      [
        PACKAGE_JSON_PATH,
        addReleaseSetup(projectPackageJson, versions, prepare, movedTo, releaseTarget === "npm"),
      ],
      ...(nodeVersion === undefined ? [] : [[NODE_VERSION_PATH, `${nodeVersion}\n`] as const]),
      ...this.getFormatterIgnores(packageJson),
      ...hookFiles,
      ...workflows
        .filter((workflow) => workflow.path !== RELEASE_WORKFLOW_PATH)
        .map((workflow): [string, string] => [workflow.path, useCleanInstall(workflow.text)]),
    ]);

    const npmPlan =
      releaseTarget === "npm"
        ? this.npmPublisher.plan(
            { names: npmNames, version: packageJson.version ?? "", isMonorepo },
            isPublishingToNpm(workflows),
            interactive,
          )
        : undefined;
    const firstFailure =
      npmPlan === undefined
        ? undefined
        : this.npmPublisher.signInAndPublish(npmPlan, hasScript(packageJson, "build"), isMonorepo);

    const written = [...files].flatMap(([path, text]) => {
      if (this.project.readText(path) === text) return [];
      this.project.writeText(path, text, { executable: path === PRE_COMMIT_HOOK_PATH });
      return [path];
    });

    return {
      _tag: "SetUp",
      target: releaseTarget,
      chainedAfter: ciWorkflowName,
      written,
      keptChecks,
      preCommitHook,
      packageManager: movedTo,
      nodeVersion,
      monorepoPackages,
      npm: npmPlan === undefined ? undefined : this.npmPublisher.trust(npmPlan, firstFailure),
    };
  }

  /**
   * The target `--target` names; else npm when the project's release workflow already publishes
   * there (the opt-in a first run made); else what package.json tells, which is never npm.
   */
  resolveTarget(
    packageJson: PackageJson,
    named: ReleaseTarget | undefined,
    workflows: ProjectWorkflow[],
  ): ReleaseTarget | Refusal {
    const target = named ?? (isPublishingToNpm(workflows) ? "npm" : readTarget(packageJson));
    if (target === "verdaccio") return refuse(new VerdaccioTargetError());
    if (target === "vscode-marketplace" && !hasScript(packageJson, "package"))
      return refuse(new MissingPackageScriptError());
    const otherRegistry = target === "npm" ? findOtherRegistry(packageJson) : undefined;
    if (otherRegistry !== undefined) return refuse(new OtherRegistryError(otherRegistry));
    return target;
  }

  /** The hook the project has, kept; else the CI workflow's checks, written as one. */
  planPreCommitHook(
    packageJson: PackageJson,
    ciWorkflow: ProjectWorkflow | undefined,
  ): PreCommitHookOutcome {
    const hooksPath = this.repository.findHooksPath();
    if (hooksPath !== undefined)
      return { _tag: "Kept", place: `git's core.hooksPath (${hooksPath})` };
    const existing = [PRE_COMMIT_HOOK_PATH, ...OTHER_PRE_COMMIT_HOOK_PATHS].find(
      (path) => this.project.readText(path) !== undefined,
    );
    if (existing !== undefined) return { _tag: "Kept", place: existing };
    if (packageJson["simple-git-hooks"] !== undefined)
      return { _tag: "Kept", place: "package.json's simple-git-hooks" };
    const checks =
      ciWorkflow === undefined ? [] : getCiChecks(ciWorkflow.text, packageJson.scripts ?? {});
    if (checks.length === 0) return { _tag: "NoCiChecks" };
    return { _tag: "Written", checks };
  }

  /** release-it starts from package.json's version: it must be the latest tag's. */
  checkVersion(packageJson: PackageJson): Refusal | undefined {
    const tag = this.repository.findLatestTag();
    const tagVersion = tag === undefined ? undefined : RELEASE_VERSION_PATTERN.exec(tag)?.[1];
    if (tag === undefined || tagVersion === undefined) return undefined;
    const version = packageJson.version ?? "none";
    if (version === tagVersion) return undefined;
    return refuse(new VersionBehindTagError(version, tag));
  }

  findCiWorkflow(workflows: ProjectWorkflow[], after: string | undefined): string | Refusal {
    if (after !== undefined) {
      const named = workflows.find((workflow) => workflow.name === after);
      if (named === undefined)
        return refuse(
          new UnknownCiWorkflowError(
            after,
            workflows.map((workflow) => workflow.name),
          ),
        );
      return named.name;
    }
    const ciWorkflows = workflows.filter((workflow) => workflow.isCi);
    const [only, ...others] = ciWorkflows;
    if (only === undefined) return refuse(new NoCiWorkflowError());
    if (others.length > 0)
      return refuse(new SeveralCiWorkflowsError(ciWorkflows.map((workflow) => workflow.name)));
    return only.name;
  }

  getFormatterIgnores(packageJson: PackageJson): [string, string][] {
    const ignores: [string, string][] = [];
    const oxfmtConfiguration = this.project.readText(OXFMT_CONFIGURATION_PATH);
    if (oxfmtConfiguration !== undefined)
      ignores.push([OXFMT_CONFIGURATION_PATH, addToOxfmtIgnore(oxfmtConfiguration)]);
    const prettierIgnore = this.project.readText(PRETTIER_IGNORE_PATH);
    if (prettierIgnore !== undefined || hasDependency(packageJson, "prettier"))
      ignores.push([PRETTIER_IGNORE_PATH, addToPrettierIgnore(prettierIgnore)]);
    return ignores;
  }
}
