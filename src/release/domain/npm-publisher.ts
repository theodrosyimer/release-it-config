/**
 * A package's first publish and its trusted publisher on npm, shared by the setup and by
 * `release-it-config publish`: a package npm does not hold yet has its latest release published by
 * hand from that release's clean commit, then the release workflow becomes its trusted publisher,
 * each stopping for the owner's two-factor approval (docs/npm-first-publish-and-trusted-publisher.md).
 * Last, the version `0.0.0-stage` npm makes when a package comes to exist is unpublished.
 * Nothing happens outside a terminal, where that approval could not reach the owner.
 */
import { RELEASE_WORKFLOW_PATH } from "#/release/contracts/project-layout";
import type { NpmRegistryPort } from "#/release/domain/npm-registry.port";
import type { RepositoryPort } from "#/release/domain/repository.port";

/** The steps on npm that can fail, in their order. */
export type NpmStep = "sign-in" | "build" | "publish" | "trust" | "remove-placeholder";

/**
 * The version npm makes when a package comes to exist: "Temporary package placeholder for staged
 * publishing", `"stub": true` (docs/npm-first-publish-and-trusted-publisher.md).
 */
export const STAGE_PLACEHOLDER_VERSION = "0.0.0-stage";

export type NpmOutcome =
  | { _tag: "NotInTerminal" }
  | { _tag: "AlreadyOptedIn" }
  | { _tag: "NoGitHubRepository" }
  | { _tag: "NoReleaseYet"; name: string }
  | { _tag: "NotAtRelease"; name: string; tag: string }
  | { _tag: "Failed"; step: NpmStep }
  | {
      _tag: "Trusted";
      name: string;
      repository: string;
      published: string | undefined;
      /** Whether npm listed `0.0.0-stage`, unpublished after the trusted publisher was added. */
      removedPlaceholder: boolean;
    };

/** What is planned on npm before anything is written: a publish needs the clean release commit. */
export type NpmPlan =
  | Exclude<NpmOutcome, { _tag: "Failed" } | { _tag: "Trusted" }>
  | { _tag: "Trust"; name: string; repository: string }
  | { _tag: "PublishThenTrust"; name: string; repository: string; version: string };

/** The file name npm's trusted publisher names: the release workflow's, its folder left out. */
const RELEASE_WORKFLOW_FILE = RELEASE_WORKFLOW_PATH.replace(/^.*\//, "");

export class NpmPublisher {
  readonly repository: RepositoryPort;
  readonly npmRegistry: NpmRegistryPort;

  constructor(repository: RepositoryPort, npmRegistry: NpmRegistryPort) {
    this.repository = repository;
    this.npmRegistry = npmRegistry;
  }

  /**
   * What to do on npm. `optedInBefore` says the project already published from its release
   * workflow, so a package npm holds needs nothing more.
   */
  plan(name: string, version: string, optedInBefore: boolean, interactive: boolean): NpmPlan {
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

  /** The owner signed in, then a package npm does not hold published: the step that failed, or none. */
  signInAndPublish(plan: NpmPlan, hasBuildScript: boolean): NpmStep | undefined {
    if (plan._tag !== "Trust" && plan._tag !== "PublishThenTrust") return undefined;
    if (!this.npmRegistry.signIn()) return "sign-in";
    if (plan._tag === "Trust") return undefined;
    if (hasBuildScript && !this.npmRegistry.build()) return "build";
    if (!this.npmRegistry.publish()) return "publish";
    return undefined;
  }

  trust(plan: NpmPlan, firstFailure: NpmStep | undefined): NpmOutcome {
    if (plan._tag !== "Trust" && plan._tag !== "PublishThenTrust") return plan;
    if (firstFailure !== undefined) return { _tag: "Failed", step: firstFailure };
    if (!this.npmRegistry.trust(plan.name, plan.repository, RELEASE_WORKFLOW_FILE))
      return { _tag: "Failed", step: "trust" };
    const hasPlaceholder = this.npmRegistry
      .listVersions(plan.name)
      .includes(STAGE_PLACEHOLDER_VERSION);
    if (hasPlaceholder && !this.npmRegistry.unpublish(plan.name, STAGE_PLACEHOLDER_VERSION))
      return { _tag: "Failed", step: "remove-placeholder" };
    return {
      _tag: "Trusted",
      name: plan.name,
      repository: plan.repository,
      published: plan._tag === "PublishThenTrust" ? plan.version : undefined,
      removedPlaceholder: hasPlaceholder,
    };
  }
}
