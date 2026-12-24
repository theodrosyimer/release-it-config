/**
 * The end of a project's release: the files that made it, and package.json without what the setup
 * wrote there for it. What the project wrote is refused before (release-losses.ts), and gone here
 * once it is allowed.
 */
import { COMMAND_LINE } from '#/release/contracts/command-line'
import {
  OTHER_RELEASE_CONFIGURATION_PATHS,
  PACKAGE_JSON_PATH,
  RELEASE_CONFIGURATION_PATH,
} from '#/release/contracts/project-layout'
import { GITHUB_PACKAGES_REGISTRY_URL } from '#/release/contracts/release-targets'
import { SHARED_CONFIGURATION } from '#/release/contracts/shared-configuration'
import {
  type PackageJson,
  type ProjectPackageJson,
  leaveOutGithubPackagesRegistry,
  parsePackageJson,
} from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import type { WorkspacePackage } from '#/release/domain/workspace.port'
import type { ProjectWorkflow } from '#/release/shared/project-workflows'
import { findPublishingTarget } from '#/release/shared/publishing-target'
import { extendsSharedConfiguration } from '#/release/shared/written-release-configuration'

/** The files that release the project: its release workflows, and every release-it configuration. */
const listReleaseFiles = (
  project: ProjectPort,
  releaseWorkflows: ReadonlyArray<string>,
): Array<string> => [
  ...releaseWorkflows,
  ...[RELEASE_CONFIGURATION_PATH, ...OTHER_RELEASE_CONFIGURATION_PATHS].filter(
    (path) => project.readText(path) !== undefined,
  ),
]

export const isReleased = (
  project: ProjectPort,
  packageJson: PackageJson,
  releaseWorkflows: ReadonlyArray<string>,
): boolean =>
  listReleaseFiles(project, releaseWorkflows).length > 0 || packageJson['release-it'] !== undefined

const RELEASE_DEPENDENCIES = ['release-it', '@release-it/conventional-changelog']

const leaveOut = (
  record: Record<string, string> | undefined,
  names: ReadonlyArray<string>,
): Record<string, string> =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([name]) => !names.includes(name)))

const removeRelease = ({ fields, raw }: ProjectPackageJson): ProjectPackageJson =>
  // JSON leaves an undefined field out
  parsePackageJson(
    JSON.stringify({
      ...raw,
      'release-it': undefined,
      scripts: leaveOut(fields.scripts, Object.keys(COMMAND_LINE.packageScripts)),
      devDependencies: leaveOut(fields.devDependencies, RELEASE_DEPENDENCIES),
    }),
  )

/** What the end of a release leaves for the owner to know, or to decide. */
export type ReleaseLeft = {
  /** The registry the release published to, which keeps what was published. */
  publishedTo: ReturnType<typeof findPublishingTarget>
  /** Whether a single package that was published there can still be published by hand. */
  isStillPublic: boolean
  /** Whether the release published with the secret VSCE_PAT, which no workflow left uses. */
  leavesMarketplaceSecret: boolean
}

export type EndedRelease = {
  /** The files to remove. */
  removed: Array<string>
  packageJson: ProjectPackageJson
  /** The package.json of each workspace package the setup changed for the release, by its path. */
  manifests: Array<[path: string, text: string]>
  left: ReleaseLeft
}

export type EndReleaseInput = {
  project: ProjectPort
  packageJson: ProjectPackageJson
  workflows: ReadonlyArray<ProjectWorkflow>
  /** The paths of the ones that release the project (release-workflows.ts). */
  releaseWorkflows: ReadonlyArray<string>
  /** The workspace's packages, its root left out: none for a single package. */
  members: ReadonlyArray<WorkspacePackage>
}

/** Each public package's package.json without the registry the setup named there. */
const listManifests = (
  project: ProjectPort,
  members: ReadonlyArray<WorkspacePackage>,
): Array<[path: string, text: string]> =>
  members
    .filter(({ isPrivate }) => !isPrivate)
    .flatMap(({ path }): Array<[string, string]> => {
      const manifestPath = `${path}/${PACKAGE_JSON_PATH}`
      const text = project.readText(manifestPath)

      if (text === undefined) return []
      const packageJson = parsePackageJson(text)

      if (packageJson.fields.publishConfig?.registry !== GITHUB_PACKAGES_REGISTRY_URL) return []
      const { raw } = leaveOutGithubPackagesRegistry(packageJson)

      return [[manifestPath, `${JSON.stringify(raw, null, 2)}\n`]]
    })

/** None for a project that is not released, whose package.json stays as it is. */
export const endRelease = ({
  project,
  packageJson,
  workflows,
  releaseWorkflows,
  members,
}: EndReleaseInput): EndedRelease | undefined => {
  if (!isReleased(project, packageJson.fields, releaseWorkflows)) return undefined
  const publishedTo = findPublishingTarget(workflows)
  const configuration = project.readText(RELEASE_CONFIGURATION_PATH)
  // A registry beside a configuration of the project's own is the project's, for a publish by hand
  const isSetUp = configuration !== undefined && extendsSharedConfiguration(configuration)
  const withoutRelease = removeRelease(packageJson)

  return {
    removed: listReleaseFiles(project, releaseWorkflows),
    packageJson: isSetUp ? leaveOutGithubPackagesRegistry(withoutRelease) : withoutRelease,
    manifests: isSetUp ? listManifests(project, members) : [],
    left: {
      publishedTo,
      isStillPublic:
        publishedTo !== undefined && members.length === 0 && packageJson.fields.private !== true,
      leavesMarketplaceSecret:
        configuration?.includes(SHARED_CONFIGURATION.extendsPaths['vscode-marketplace']) === true &&
        !workflows.some(
          ({ path, text }) => !releaseWorkflows.includes(path) && text.includes('VSCE_PAT'),
        ),
    },
  }
}
