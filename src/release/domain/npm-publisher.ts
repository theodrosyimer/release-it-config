/**
 * The first publish and the trusted publisher on npm, shared by the setup and by
 * `release-it-config package publish`, for one package or for every published package of a monorepo: the
 * packages whose latest release npm does not hold, a first one or one it refused to the release
 * workflow, have it published by hand from that release's clean commit, then the release workflow
 * becomes each package's trusted publisher, each step stopping for the owner's two-factor approval
 * (docs/npm-first-publish-and-trusted-publisher.md).
 * Last, the version `0.0.0-stage` npm makes when a package comes to exist is unpublished, once npm
 * lists another one: npm shows a first publish minutes after it, and until then the placeholder is
 * the only version the package has.
 * Nothing happens outside a terminal, where that approval could not reach the owner.
 */
import { RELEASE_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import type { NpmRegistryPort } from '#/release/domain/npm-registry.port'
import type { RepositoryPort } from '#/release/domain/repository.port'

/** The steps on npm that can fail, in their order. */
export type NpmStep = 'sign-in' | 'build' | 'publish' | 'trust' | 'remove-placeholder'

/**
 * The version npm makes when a package comes to exist: "Temporary package placeholder for staged
 * publishing", `"stub": true` (docs/npm-first-publish-and-trusted-publisher.md).
 */
export const STAGE_PLACEHOLDER_VERSION = '0.0.0-stage'

export type NpmOutcome =
  | { _tag: 'NotInTerminal' }
  | { _tag: 'AlreadyOptedIn' }
  | { _tag: 'NoGitHubRepository' }
  | { _tag: 'NoReleaseYet'; packages: Array<string> }
  | { _tag: 'NotAtRelease'; packages: Array<string>; tag: string }
  | { _tag: 'Failed'; step: NpmStep }
  | {
      _tag: 'Trusted'
      packages: Array<string>
      repository: string
      /** The version published by hand; none when npm held every package already. */
      published: string | undefined
      /** The packages whose `0.0.0-stage` was unpublished after their trusted publisher was added. */
      removedPlaceholders: Array<string>
      /** The packages npm lists no release of yet: their placeholder is for a later run to remove. */
      notListedYet: Array<string>
    }

/** What is planned on npm before anything is written: a publish needs the clean release commit. */
export type NpmPlan =
  | Exclude<NpmOutcome, { _tag: 'Failed' } | { _tag: 'Trusted' }>
  | { _tag: 'Trust'; packages: Array<string>; repository: string }
  | { _tag: 'PublishThenTrust'; packages: Array<string>; repository: string; version: string }

/** What is published: one package, or every published package of a monorepo, at one version. */
export type NpmPackages = { names: Array<string>; version: string; isMonorepo: boolean }

/** The file name npm's trusted publisher names: the release workflow's, its folder left out. */
const RELEASE_WORKFLOW_FILE = RELEASE_WORKFLOW_PATH.replace(/^.*\//, '')

export class NpmPublisher {
  readonly repository: RepositoryPort
  readonly npmRegistry: NpmRegistryPort

  constructor(repository: RepositoryPort, npmRegistry: NpmRegistryPort) {
    this.repository = repository
    this.npmRegistry = npmRegistry
  }

  /**
   * What to do on npm. `optedInBefore` says the project already published from its release
   * workflow, so packages whose latest release npm holds need nothing more.
   */
  plan({ names, version }: NpmPackages, optedInBefore: boolean, interactive: boolean): NpmPlan {
    if (!interactive) return { _tag: 'NotInTerminal' }
    const tag = this.repository.findLatestTag()
    // What npm lacks: the package, or its latest release, which a refused workflow leaves unpublished
    const unpublished = names.filter(
      (name) =>
        !this.npmRegistry.isPublished(name) ||
        (tag !== undefined && !this.npmRegistry.holdsVersion(name, version)),
    )

    if (unpublished.length === 0 && optedInBefore) return { _tag: 'AlreadyOptedIn' }
    const repository = this.repository.findGitHubRepository()

    if (repository === undefined) return { _tag: 'NoGitHubRepository' }

    if (unpublished.length === 0) return { _tag: 'Trust', packages: names, repository }

    if (tag === undefined) return { _tag: 'NoReleaseYet', packages: unpublished }

    if (!this.repository.isCleanAt(tag)) return { _tag: 'NotAtRelease', packages: unpublished, tag }

    return { _tag: 'PublishThenTrust', packages: names, repository, version }
  }

  /** The owner signed in, then the packages npm does not hold published: the step that failed, or none. */
  signInAndPublish(
    plan: NpmPlan,
    hasBuildScript: boolean,
    isMonorepo: boolean,
  ): NpmStep | undefined {
    if (plan._tag !== 'Trust' && plan._tag !== 'PublishThenTrust') return undefined

    if (!this.npmRegistry.signIn()) return 'sign-in'

    if (plan._tag === 'Trust') return undefined

    if (hasBuildScript && !this.npmRegistry.build()) return 'build'
    const published = isMonorepo ? this.npmRegistry.publishWorkspace() : this.npmRegistry.publish()

    return published ? undefined : 'publish'
  }

  trust(plan: NpmPlan, firstFailure: NpmStep | undefined): NpmOutcome {
    if (plan._tag !== 'Trust' && plan._tag !== 'PublishThenTrust') return plan

    if (firstFailure !== undefined) return { _tag: 'Failed', step: firstFailure }
    const removedPlaceholders: Array<string> = []
    const notListedYet: Array<string> = []

    for (const name of plan.packages) {
      if (!this.npmRegistry.trust(name, plan.repository, RELEASE_WORKFLOW_FILE))
        return { _tag: 'Failed', step: 'trust' }

      const versions = this.npmRegistry.listVersions(name)

      if (versions.every((version) => version === STAGE_PLACEHOLDER_VERSION)) {
        notListedYet.push(name)
        continue
      }

      if (!versions.includes(STAGE_PLACEHOLDER_VERSION)) continue

      if (!this.npmRegistry.unpublish(name, STAGE_PLACEHOLDER_VERSION))
        return { _tag: 'Failed', step: 'remove-placeholder' }
      removedPlaceholders.push(name)
    }

    return {
      _tag: 'Trusted',
      packages: plan.packages,
      repository: plan.repository,
      published: plan._tag === 'PublishThenTrust' ? plan.version : undefined,
      removedPlaceholders,
      notListedYet,
    }
  }
}
