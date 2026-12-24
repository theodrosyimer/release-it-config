import { z } from 'zod'

import { COMMAND_LINE } from '#/release/contracts/command-line'
/**
 * The project's package.json at the boundary: what the setup reads from it (the release target,
 * the version, the scripts and tools it has), and the scripts and development dependencies it
 * adds. Every other field is kept as it is.
 */
import { GITHUB_PACKAGES_REGISTRY_URL } from '#/release/contracts/release-targets'
import { NPM_REGISTRY_URL, type ReleaseTarget } from '#/release/contracts/release-targets'
import { SHARED_CONFIGURATION } from '#/release/contracts/shared-configuration'

/**
 * A file or a folder from the project's root, written plainly: names of letters, digits, `.`, `_`,
 * `@` and `-`, with `/` between them. No wildcard, no `+` or `?` (GitHub reads them as repetitions),
 * no `!`, no `./` and no `..`: such a path means the same to GitHub and to git, and holds nothing a
 * workflow would evaluate.
 */
export const isPlainPath = (path: string): boolean =>
  path.split('/').every((name) => /^[\w.@-]+$/.test(name) && name !== '.' && name !== '..')

const dependenciesSchema = z.record(z.string(), z.string()).optional()

export const packageJsonSchema = z.looseObject({
  name: z.string().optional(),
  version: z.string().optional(),
  packageManager: z.string().optional(),
  private: z.boolean().optional(),
  engines: z.looseObject({ vscode: z.string().optional() }).optional(),
  publishConfig: z.looseObject({ registry: z.string().optional() }).optional(),
  main: z.string().optional(),
  module: z.string().optional(),
  types: z.string().optional(),
  typings: z.string().optional(),
  bin: z.union([z.string(), z.record(z.string(), z.string())]).optional(),
  exports: z.unknown().optional(),
  files: z.array(z.string()).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  dependencies: dependenciesSchema,
  devDependencies: dependenciesSchema,
  peerDependencies: dependenciesSchema,
  'release-it': z.unknown().optional(),
  // What the project tells this setup: the documents a check of its own reads
  'release-it-config': z
    .looseObject({ checkedDocuments: z.array(z.string()).optional() })
    .optional(),
})

export type PackageJson = z.infer<typeof packageJsonSchema>

/** package.json as written, every field in its own order: a Zod object puts its known keys first. */
const rawPackageJsonSchema = z.record(z.string(), z.unknown())

export type ProjectPackageJson = {
  /** What the setup reads. */
  fields: PackageJson
  /** What the setup writes back, its keys in the project's order. */
  raw: Record<string, unknown>
}

/**
 * The exact versions the setup writes: release-it's, its changelog plugin's, the shared
 * configuration's, and the pnpm it ships with (its own `packageManager`, which Renovate keeps at
 * pnpm's latest).
 */
export type ReleaseVersions = {
  releaseIt: string
  conventionalChangelog: string
  sharedConfiguration: string
  packageManager: string
  /** The setup's own `.nvmrc`, the latest Node, which Renovate keeps current. */
  nodeVersion: string
}

const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, '')

export const parsePackageJson = (text: string): ProjectPackageJson => {
  const json: unknown = JSON.parse(text)

  return { fields: packageJsonSchema.parse(json), raw: rawPackageJsonSchema.parse(json) }
}

/**
 * The release target package.json tells: a VS Code extension's Marketplace, or the GitHub release
 * alone. npm is never read from it: publishing to npm is opt-in (AGENTS.md).
 */
export const readTarget = (packageJson: PackageJson): ReleaseTarget =>
  packageJson.engines?.vscode === undefined ? 'github-release' : 'vscode-marketplace'

/** The registry package.json publishes to when it names one other than npm's. */
export const findOtherRegistry = (packageJson: PackageJson): string | undefined => {
  const registry = packageJson.publishConfig?.registry

  if (registry === undefined) return undefined

  return withoutTrailingSlash(registry) === withoutTrailingSlash(NPM_REGISTRY_URL)
    ? undefined
    : registry
}

/** A pnpm `packageManager`'s version as numbers; none when it names no pnpm. */
const parsePnpmVersion = (packageManager: string): Array<number> | undefined => {
  const match = /^pnpm@(\d+)\.(\d+)\.(\d+)/.exec(packageManager)

  return match === null ? undefined : match.slice(1).map(Number)
}

const isOlder = (version: Array<number>, than: Array<number>): boolean => {
  const index = version.findIndex((part, position) => part !== than[position])

  return index !== -1 && (version[index] ?? 0) < (than[index] ?? 0)
}

/**
 * What the setup does with `packageManager`: the project moves to the pnpm the setup ships with
 * when it names an older pnpm or none, and keeps a newer one. The release workflow's
 * `pnpm/action-setup` reads pnpm's version there, and its `pnpm ci` does not run on pnpm 10
 * (`ERR_PNPM_CI_NOT_IMPLEMENTED`, pnpm 10.33.0, measured 2026-12-10).
 */
export type PackageManagerPlan =
  | { _tag: 'Keep' }
  | { _tag: 'Move'; to: string }
  | { _tag: 'OtherManager'; packageManager: string }

export const planPackageManager = (packageJson: PackageJson, own: string): PackageManagerPlan => {
  const current = packageJson.packageManager

  if (current === undefined) return { _tag: 'Move', to: own }
  const currentVersion = parsePnpmVersion(current)

  if (currentVersion === undefined) return { _tag: 'OtherManager', packageManager: current }
  const ownVersion = parsePnpmVersion(own) ?? []

  return isOlder(currentVersion, ownVersion) ? { _tag: 'Move', to: own } : { _tag: 'Keep' }
}

/**
 * Whether the project installs a tool: as a dependency, a development dependency, or a peer
 * dependency, which pnpm installs too (`autoInstallPeers`, on by default), as `@thyi/oxc-config`
 * asks for oxfmt and oxlint.
 */
export const hasDependency = (packageJson: PackageJson, name: string): boolean =>
  packageJson.dependencies?.[name] !== undefined ||
  packageJson.devDependencies?.[name] !== undefined ||
  packageJson.peerDependencies?.[name] !== undefined

export const hasScript = (packageJson: PackageJson, name: string): boolean =>
  packageJson.scripts?.[name] !== undefined

/** Every path an `exports` value names, through its conditions and subpaths, at any depth. */
const collectExportPaths = (value: unknown): Array<string> => {
  if (typeof value === 'string') return [value]

  if (typeof value !== 'object' || value === null) return []

  return Object.values(value).flatMap(collectExportPaths)
}

/** The package's entry points (`main`, `module`, `types`, `typings`, `exports`, `bin`), from its root. */
export const getEntryPoints = (packageJson: PackageJson): Array<string> => {
  const { main, module, types, typings, bin, exports } = packageJson
  const binPaths = typeof bin === 'string' ? [bin] : Object.values(bin ?? {})
  const paths = [main, module, types, typings, ...binPaths, ...collectExportPaths(exports)]

  return paths.flatMap((path) => (path === undefined ? [] : [path.replace(/^\.\//, '')]))
}

/**
 * What npm must publish of the package: the top folder of each entry point, or the file itself when
 * it sits at the root, in code-unit order. None when the package names no entry point.
 */
const getPublishedFiles = (packageJson: PackageJson): Array<string> => {
  const tops = getEntryPoints(packageJson).map((path) => path.replace(/\/.*$/, ''))

  return [...new Set(tops)].sort()
}

/**
 * `repository`, `homepage` and `bugs` for the GitHub repository given (`owner/name`), in the forms
 * `npm init` writes, each only where package.json has none: npm's trusted publishing checks
 * `repository.url` against the repository the release workflow runs in.
 */
const getRepositoryFields = (
  raw: Record<string, unknown>,
  gitHubRepository: string,
): Record<string, unknown> => {
  const web = `https://github.com/${gitHubRepository}`

  return {
    ...(raw['repository'] === undefined && { repository: { type: 'git', url: `git+${web}.git` } }),
    ...(raw['homepage'] === undefined && { homepage: `${web}#readme` }),
    ...(raw['bugs'] === undefined && { bugs: { url: `${web}/issues` } }),
  }
}

/** Code-unit order, so the written file does not depend on the runtime's collation. */
const sortByKey = (record: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(record).sort(([left], [right]) => (left < right ? -1 : 1)))

/** package.json with the release scripts and release-it's development dependencies, at exact versions. */
// package.json's publishConfig as written, none when it has none
const readPublishConfig = (raw: Record<string, unknown>): Record<string, unknown> =>
  z
    .record(z.string(), z.unknown())
    .catch({})
    .parse(raw['publishConfig'] ?? {})

// publishConfig as the target needs it: GitHub Packages' registry named for that target, and
// removed, with publishConfig when nothing else is left, when a run stops publishing there
const getPublishConfig = (
  raw: Record<string, unknown>,
  publishing: 'npm' | 'github-packages' | undefined,
): Record<string, unknown> => {
  const { registry, ...rest } = readPublishConfig(raw)

  if (publishing === 'github-packages')
    return { publishConfig: { ...rest, registry: GITHUB_PACKAGES_REGISTRY_URL } }

  if (registry !== GITHUB_PACKAGES_REGISTRY_URL) return {}

  return Object.keys(rest).length > 0 ? { publishConfig: rest } : { publishConfig: undefined }
}

/**
 * package.json as the CI of a project that is not released needs it: this package alone among its
 * development dependencies, at an exact version, which the daily vulnerability fix runs; and the pnpm
 * the project moves to, none when it keeps its own.
 */
export const addCiSetup = (
  { fields, raw }: ProjectPackageJson,
  version: string,
  packageManager: string | undefined,
): string => {
  const updated = {
    ...raw,
    ...(packageManager !== undefined && { packageManager }),
    devDependencies: sortByKey({
      ...fields.devDependencies,
      [SHARED_CONFIGURATION.packageName]: version,
    }),
  }

  return `${JSON.stringify(updated, null, 2)}\n`
}

/** The first-publish script the setup writes: `release-it-config publish` before version 6. */
const FIRST_PUBLISH_BY_SETUP = /^release-it-config (?:package )?publish\b/

export const addReleaseSetup = (
  { fields, raw }: ProjectPackageJson,
  versions: ReleaseVersions,
  packageManager: string | undefined,
  // Where the package publishes: npm, GitHub Packages, or nowhere
  publishing: 'npm' | 'github-packages' | undefined,
  gitHubRepository: string | undefined,
): string => {
  const publishesToNpm = publishing === 'npm'
  const publishes = publishing !== undefined
  const scripts = COMMAND_LINE.packageScripts
  const firstPublish = scripts['release:first-publish'].command
  // Stopping npm removes the setup's own first-publish script, never one the project wrote.
  const projectScripts = Object.fromEntries(
    Object.entries(fields.scripts ?? {}).filter(
      ([name, command]) =>
        publishesToNpm || name !== 'release:first-publish' || !FIRST_PUBLISH_BY_SETUP.test(command),
    ),
  )
  const publishedFiles = publishes && raw['files'] === undefined ? getPublishedFiles(fields) : []
  const updated = {
    ...raw,
    ...(publishedFiles.length > 0 && { files: publishedFiles }),
    ...(publishes && gitHubRepository !== undefined && getRepositoryFields(raw, gitHubRepository)),
    // GitHub Packages is named in publishConfig: pnpm publish reads the registry there
    ...getPublishConfig(raw, publishing),
    ...(packageManager !== undefined && { packageManager }),
    scripts: {
      ...projectScripts,
      release: scripts.release.command,
      'release:dry': scripts['release:dry'].command,
      ...(publishesToNpm && { 'release:first-publish': firstPublish }),
    },
    devDependencies: sortByKey({
      ...fields.devDependencies,
      '@release-it/conventional-changelog': versions.conventionalChangelog,
      [SHARED_CONFIGURATION.packageName]: versions.sharedConfiguration,
      'release-it': versions.releaseIt,
    }),
  }

  return `${JSON.stringify(updated, null, 2)}\n`
}

/**
 * package.json without the GitHub Packages registry the setup named in its publishConfig, the rest of
 * publishConfig kept.
 */
export const leaveOutGithubPackagesRegistry = ({ raw }: ProjectPackageJson): ProjectPackageJson =>
  parsePackageJson(JSON.stringify({ ...raw, ...getPublishConfig(raw, undefined) }))

/**
 * A workspace package's package.json naming GitHub Packages' registry, its other fields kept: the
 * monorepo publishes it there with `pnpm -r publish`.
 *
 * @param packageJson - The workspace package's package.json, as written.
 */
export const nameGithubPackagesRegistry = ({ raw }: ProjectPackageJson): string =>
  `${JSON.stringify({ ...raw, ...getPublishConfig(raw, 'github-packages') }, null, 2)}\n`
