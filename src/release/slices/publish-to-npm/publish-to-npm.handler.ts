/**
 * `release-it-config publish`, which a project runs as `pnpm release:first-publish`: from a
 * terminal, signs the owner in, publishes the latest release when npm does not hold the package
 * (from that release's clean commit), then adds the release workflow as its trusted publisher,
 * each stopping for the owner's two-factor approval. For a package npm holds, it adds the trusted
 * publisher alone. In a monorepo it does so for every workspace package that is not private, at
 * one version, the root's. It writes no file.
 */
import type { Executable } from "#/core/executable";
import { PACKAGE_JSON_PATH } from "#/release/contracts/project-layout";
import type { NpmRegistryPort } from "#/release/domain/npm-registry.port";
import { NpmPublisher, type NpmOutcome } from "#/release/domain/npm-publisher";
import { hasScript, parsePackageJson } from "#/release/domain/package-json";
import type { ProjectPort } from "#/release/domain/project.port";
import type { RepositoryPort } from "#/release/domain/repository.port";
import { getPublishedPackageNames, type WorkspacePort } from "#/release/domain/workspace.port";
import {
  NoPackageJsonError,
  NoPackageNameError,
  type PublishToNpmError,
} from "#/release/slices/publish-to-npm/publish-to-npm.errors";

export type PublishToNpmInput = {
  /** Whether the owner runs it from a terminal, where npm's two-factor prompt can reach them. */
  interactive: boolean;
};

export type PublishToNpmAnswer =
  | { _tag: "Done"; npm: NpmOutcome }
  | { _tag: "Refused"; error: PublishToNpmError };

export class PublishToNpmHandler implements Executable<PublishToNpmInput, PublishToNpmAnswer> {
  readonly project: ProjectPort;
  readonly workspace: WorkspacePort;
  readonly npmPublisher: NpmPublisher;

  constructor(
    project: ProjectPort,
    repository: RepositoryPort,
    npmRegistry: NpmRegistryPort,
    workspace: WorkspacePort,
  ) {
    this.project = project;
    this.workspace = workspace;
    this.npmPublisher = new NpmPublisher(repository, npmRegistry);
  }

  execute({ interactive }: PublishToNpmInput): PublishToNpmAnswer {
    const text = this.project.readText(PACKAGE_JSON_PATH);
    if (text === undefined) return { _tag: "Refused", error: new NoPackageJsonError() };
    const packageJson = parsePackageJson(text).fields;
    const monorepoPackages = getPublishedPackageNames(this.workspace.listPackages());
    const isMonorepo = monorepoPackages.length > 0;
    const ownName = packageJson.name === undefined ? undefined : [packageJson.name];
    const names = isMonorepo ? monorepoPackages : ownName;
    if (names === undefined) return { _tag: "Refused", error: new NoPackageNameError() };

    // Run on purpose, so a package npm holds gets its trusted publisher again whatever ran before.
    const plan = this.npmPublisher.plan(
      { names, version: packageJson.version ?? "", isMonorepo },
      false,
      interactive,
    );
    const firstFailure = this.npmPublisher.signInAndPublish(
      plan,
      hasScript(packageJson, "build"),
      isMonorepo,
    );
    return { _tag: "Done", npm: this.npmPublisher.trust(plan, firstFailure) };
  }
}
