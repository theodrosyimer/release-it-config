/**
 * Sets a project up, once, from its root, for its release target: writes `.release-it.json`
 * extending the shared configuration, the release workflow from the owner's template, the release
 * scripts and release-it's development dependencies in package.json, and keeps CHANGELOG.md out
 * of the project's formatter. A project that cannot release with the setup is refused before
 * anything is written.
 */
import type { Executable } from "#/core/executable";
import {
  OTHER_RELEASE_CONFIGURATION_PATHS,
  OXFMT_CONFIGURATION_PATH,
  PACKAGE_JSON_PATH,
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
  readTarget,
  type PackageJson,
  type ReleaseVersions,
} from "#/release/slices/set-up-project/package-json";
import type { ProjectPort } from "#/release/slices/set-up-project/project.port";
import {
  getActionPins,
  readProjectWorkflows,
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
  OtherRegistryError,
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
};

export type SetUpProjectAnswer =
  | {
      _tag: "SetUp";
      target: ReleaseTarget;
      /** The CI workflow the release runs after; none when it runs on every push to main. */
      chainedAfter: string | undefined;
      written: string[];
      keptChecks: string[];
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

const RELEASE_VERSION_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

export class SetUpProjectHandler implements Executable<SetUpProjectInput, SetUpProjectAnswer> {
  readonly project: ProjectPort;
  readonly repository: RepositoryPort;

  constructor(project: ProjectPort, repository: RepositoryPort) {
    this.project = project;
    this.repository = repository;
  }

  execute({ target, after, templates, versions }: SetUpProjectInput): SetUpProjectAnswer {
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

    const versionRefusal = this.checkVersion(packageJson);
    if (versionRefusal !== undefined) return versionRefusal;

    const ciWorkflowName = this.findCiWorkflow(workflows, after);
    if (isRefusal(ciWorkflowName)) return ciWorkflowName;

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
      [PACKAGE_JSON_PATH, addReleaseSetup(projectPackageJson, versions)],
      ...this.getFormatterIgnores(packageJson),
    ]);

    const written = [...files].flatMap(([path, text]) => {
      if (this.project.readText(path) === text) return [];
      this.project.writeText(path, text);
      return [path];
    });

    return {
      _tag: "SetUp",
      target: releaseTarget,
      chainedAfter: ciWorkflowName,
      written,
      keptChecks,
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
