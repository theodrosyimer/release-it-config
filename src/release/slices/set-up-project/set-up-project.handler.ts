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
} from "#/release/slices/set-up-project/package-json";
import type { NpmRegistryPort } from "#/release/slices/set-up-project/npm-registry.port";
import {
  createPreCommitHook,
  getCiChecks,
  getPrepareScript,
} from "#/release/slices/set-up-project/pre-commit-hook";
import type { ProjectPort } from "#/release/slices/set-up-project/project.port";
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
import type { RepositoryPort } from "#/release/slices/set-up-project/repository.port";
import {
  MissingPackageScriptError,
  NoPackageJsonError,
  NoPackageNameError,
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

/**
 * What the setup did on npm for a project that publishes there: a package npm does not hold yet
 * has its latest release published by hand, then every package gets the release workflow as its
 * trusted publisher, each stopping for the owner's two-factor approval
 * (docs/npm-first-publish-and-trusted-publisher.md). Done on the run that opts in, or while npm
 * does not hold the package; never again after.
 */
export type NpmOutcome =
  | { _tag: "NotInTerminal" }
  | { _tag: "AlreadyOptedIn" }
  | { _tag: "NoGitHubRepository" }
  | { _tag: "NoReleaseYet"; name: string }
  | { _tag: "NotAtRelease"; name: string; tag: string }
  | { _tag: "Failed"; step: NpmStep }
  | { _tag: "Trusted"; name: string; repository: string; published: string | undefined };

/** The project's pre-commit hook: the one it had, the one the setup wrote, or none. */
export type PreCommitHookOutcome =
  | { _tag: "Kept"; place: string }
  | { _tag: "Written"; checks: string[] }
  | { _tag: "NoCiChecks" };

/** The steps on npm that can fail, in their order. */
export type NpmStep = "sign-in" | "build" | "publish" | "trust";

/** What the setup plans on npm before it writes anything: a publish needs the clean release commit. */
type NpmPlan =
  | Exclude<NpmOutcome, { _tag: "Failed" } | { _tag: "Trusted" }>
  | { _tag: "Trust"; name: string; repository: string }
  | { _tag: "PublishThenTrust"; name: string; repository: string; version: string };

export type SetUpProjectAnswer =
  | {
      _tag: "SetUp";
      target: ReleaseTarget;
      /** The CI workflow the release runs after; none when it runs on every push to main. */
      chainedAfter: string | undefined;
      written: string[];
      keptChecks: string[];
      preCommitHook: PreCommitHookOutcome;
      /** The pnpm `packageManager` moved to; none when the project kept its own. */
      packageManager: string | undefined;
      /** What it did on npm; none for a target other than npm. */
      npm: NpmOutcome | undefined;
    }
  | { _tag: "Refused"; error: SetUpProjectError };

type Refusal = { _tag: "Refused"; error: SetUpProjectError };

const refuse = (error: SetUpProjectError): Refusal => ({ _tag: "Refused", error });

const isRefusal = <Value>(value: Value | Refusal): value is Refusal =>
  typeof value === "object" && value !== null && "_tag" in value && value._tag === "Refused";

/** Whether the project's release workflow publishes to npm: the opt-in a first run with `--target npm` made. */
const isPublishingToNpm = (workflows: ProjectWorkflow[]): boolean =>
  workflows.some(
    (workflow) =>
      workflow.path === RELEASE_WORKFLOW_PATH && /^\s*run:\s*pnpm publish\b/m.test(workflow.text),
  );

/** The file name npm's trusted publisher names: the release workflow's, its folder left out. */
const RELEASE_WORKFLOW_FILE = RELEASE_WORKFLOW_PATH.replace(/^.*\//, "");

const RELEASE_VERSION_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

export class SetUpProjectHandler implements Executable<SetUpProjectInput, SetUpProjectAnswer> {
  readonly project: ProjectPort;
  readonly repository: RepositoryPort;
  readonly npmRegistry: NpmRegistryPort;

  constructor(project: ProjectPort, repository: RepositoryPort, npmRegistry: NpmRegistryPort) {
    this.project = project;
    this.repository = repository;
    this.npmRegistry = npmRegistry;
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

    const packageName = packageJson.name;
    if (releaseTarget === "npm" && packageName === undefined)
      return refuse(new NoPackageNameError());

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

    const releaseConfigurationText = this.project.readText(RELEASE_CONFIGURATION_PATH);
    const keptChecks = getProjectChecks(releaseConfigurationText);
    const files = new Map<string, string>([
      [
        RELEASE_CONFIGURATION_PATH,
        createReleaseConfiguration({
          target: releaseTarget,
          releaseItMajor: versions.releaseIt.replace(/\..*$/, ""),
          projectChecks: keptChecks,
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
          tools: {
            oxfmt: hasDependency(packageJson, "oxfmt"),
            oxlint: hasDependency(packageJson, "oxlint"),
          },
        }),
      ],
      [PACKAGE_JSON_PATH, addReleaseSetup(projectPackageJson, versions, prepare, movedTo)],
      ...this.getFormatterIgnores(packageJson),
      ...hookFiles,
      ...workflows
        .filter((workflow) => workflow.path !== RELEASE_WORKFLOW_PATH)
        .map((workflow): [string, string] => [workflow.path, useCleanInstall(workflow.text)]),
    ]);

    const npmPlan =
      releaseTarget === "npm" && packageName !== undefined
        ? this.planNpm(
            packageName,
            packageJson.version ?? "",
            isPublishingToNpm(workflows),
            interactive,
          )
        : undefined;
    const firstFailure =
      npmPlan === undefined ? undefined : this.signInAndPublish(npmPlan, packageJson);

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
      npm: npmPlan === undefined ? undefined : this.trustPublisher(npmPlan, firstFailure),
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

  planNpm(name: string, version: string, optedInBefore: boolean, interactive: boolean): NpmPlan {
    if (!interactive) return { _tag: "NotInTerminal" };
    const isPublished = this.npmRegistry.isPublished(name);
    if (isPublished && optedInBefore) return { _tag: "AlreadyOptedIn" };
    const repository = this.repository.findGitHubRepository();
    if (repository === undefined) return { _tag: "NoGitHubRepository" };
    if (isPublished) return { _tag: "Trust", name, repository };
    const tag = this.repository.findLatestTag();
    if (tag === undefined) return { _tag: "NoReleaseYet", name };
    if (!this.repository.isCleanAt(tag)) return { _tag: "NotAtRelease", name, tag };
    return { _tag: "PublishThenTrust", name, repository, version };
  }

  /**
   * Before any file is written: the owner signed in, then a package npm does not hold published by
   * hand from its clean release commit. The step that failed, or none.
   */
  signInAndPublish(plan: NpmPlan, packageJson: PackageJson): NpmStep | undefined {
    if (plan._tag !== "Trust" && plan._tag !== "PublishThenTrust") return undefined;
    if (!this.npmRegistry.signIn()) return "sign-in";
    if (plan._tag === "Trust") return undefined;
    if (hasScript(packageJson, "build") && !this.npmRegistry.build()) return "build";
    if (!this.npmRegistry.publish()) return "publish";
    return undefined;
  }

  trustPublisher(plan: NpmPlan, firstFailure: NpmStep | undefined): NpmOutcome {
    if (plan._tag !== "Trust" && plan._tag !== "PublishThenTrust") return plan;
    if (firstFailure !== undefined) return { _tag: "Failed", step: firstFailure };
    if (!this.npmRegistry.trust(plan.name, plan.repository, RELEASE_WORKFLOW_FILE))
      return { _tag: "Failed", step: "trust" };
    return {
      _tag: "Trusted",
      name: plan.name,
      repository: plan.repository,
      published: plan._tag === "PublishThenTrust" ? plan.version : undefined,
    };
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
    const checks = ciWorkflow === undefined ? [] : getCiChecks(ciWorkflow.text);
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

  findCiWorkflow(
    workflows: ProjectWorkflow[],
    after: string | undefined,
  ): string | undefined | Refusal {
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
    if (ciWorkflows.length > 1)
      return refuse(new SeveralCiWorkflowsError(ciWorkflows.map((workflow) => workflow.name)));
    return ciWorkflows[0]?.name;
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
