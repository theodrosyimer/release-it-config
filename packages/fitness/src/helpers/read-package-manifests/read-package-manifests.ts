/**
 * Every package of a project with its package.json, as the functions' appliesTo read them (AGENTS.md,
 * "Every function runs wherever it applies"): the root, which pnpm counts as a package of every
 * workspace, and each member `pnpm-workspace.yaml` lists, the functions' own copy left out. A
 * package.json the workspace does not list (a vendored copy, a test fixture, a template) is no
 * package of the project, as pnpm reads it.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { dropCopies } from '#/helpers/copy-marker/copy-marker'
import { getOwnSources } from '#/helpers/get-own-sources/get-own-sources'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import { listWorkspaceMembers } from '#/helpers/read-workspace-packages/read-workspace-packages'
import type { Package, PackageManifest } from '#/runner/check/check'

/**
 * The packages of a project: its root, and the members its workspace lists.
 *
 * @param root - The project's root.
 */
export const readPackageManifests = (root: string): Array<PackageManifest> =>
  [
    ...(existsSync(join(root, 'package.json')) ? ['.'] : []),
    ...listWorkspaceMembers(root).filter((member) => member !== '.'),
  ].map((path) => ({
    path,
    manifest: parseJson(readFileSync(join(root, path, 'package.json'), 'utf8')),
  }))

/**
 * The packages of a project with the files git lists in each, the setup's copy left out.
 *
 * @param root - The project's root, inside a git work tree.
 */
export const readPackages = (root: string): Array<Package> => {
  const packages = readPackageManifests(root)
  // The setup's copy is no code of the project, though a single package's root holds it
  const files = dropCopies(listFilesOnDisk(root))
    .toSorted()
    .map((path) => ({ path }))

  return packages.map((manifest) => ({
    ...manifest,
    files: getOwnSources(manifest.path, packages, files).map(({ path }) => path),
  }))
}
