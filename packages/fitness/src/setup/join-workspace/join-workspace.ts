/**
 * The copy's place in the project's workspace (prd.json fitness/setup/workspace): the root names it
 * as a development dependency, so `pnpm fitness project check` runs its bin, and the workspace holds
 * the overrides its dependencies need.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, matchesGlob } from 'node:path'

import { parse, parseDocument } from 'yaml'
import { z } from 'zod'

import { COPY_FOLDER } from '#/helpers/copy-record/copy-record'
import { FITNESS_ROOT } from '#/setup/copy-functions/copy-functions'

const fitnessWorkspaceSchema = z.object({ overrides: z.record(z.string(), z.string()) })

// A single package's workspace lists no packages: the copy becomes its one member
const workspacePackagesSchema = z.object({ packages: z.array(z.string()).default([]) })

const manifestSchema = z.record(z.string(), z.unknown())

const rootManifestSchema = z.object({
  devDependencies: z.record(z.string(), z.string()).default({}),
})

/**
 * Makes the copy a member the project runs.
 *
 * @param root - The project's root.
 */
export const joinWorkspace = (root: string): void => {
  const path = join(root, 'package.json')
  // The manifest as written, its fields in their order; its devDependencies read through the schema
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
  // The project's formatter orders the dependencies (oxfmt's sortPackageJson)
  const devDependencies = {
    ...rootManifestSchema.parse(manifest).devDependencies,
    '@repo/fitness': 'workspace:*',
  }

  writeFileSync(path, `${JSON.stringify({ ...manifest, devDependencies }, null, 2)}\n`)

  // The overrides the copy's dependencies need, fitness's own: pnpm reads them at the root only
  const { overrides } = fitnessWorkspaceSchema.parse(
    parse(readFileSync(join(FITNESS_ROOT, 'pnpm-workspace.yaml'), 'utf8')),
  )
  const workspacePath = join(root, 'pnpm-workspace.yaml')
  // A single package may hold no workspace file: the setup writes one, from an empty text, since a
  // {} would keep every value inline, which pnpm cannot edit
  const workspace = parseDocument(
    existsSync(workspacePath) ? readFileSync(workspacePath, 'utf8') : '',
  )
  const { packages } = workspacePackagesSchema.parse(workspace.toJS() ?? {})

  // The copy is a member only where the workspace lists it
  if (!packages.some((pattern) => matchesGlob(COPY_FOLDER, pattern))) {
    // A missing key would take the path as a scalar: the list comes first
    if (!workspace.has('packages')) workspace.set('packages', workspace.createNode([]))

    workspace.addIn(['packages'], COPY_FOLDER)
  }

  // An override the project sets is its own, kept as it is
  for (const [name, version] of Object.entries(overrides))
    if (!workspace.hasIn(['overrides', name])) workspace.setIn(['overrides', name], version)

  writeFileSync(workspacePath, workspace.toString())
}
