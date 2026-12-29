/**
 * The project's pnpm workspace, read from `pnpm-workspace.yaml`: the root, and every folder a
 * `packages` pattern matches that holds a package.json, a `!` pattern taking folders out (pnpm's
 * own rules). fitness's copy is left out: a single package that holds it is no monorepo. Read with
 * Node's `fs.globSync`, never with `pnpm ls -r`: run from inside vitest, `pnpm ls -r` wrote a
 * `pnpm-lock.yaml` into the workspace (pnpm 12.11.2, 2026-12-10), which made a clean release commit
 * look changed.
 */
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { parse } from 'yaml'
import { z } from 'zod'

import type { WorkspacePackage, WorkspacePort } from '#/release/domain/workspace.port'

const workspaceSchema = z.object({ packages: z.array(z.string()).optional() })

const packageJsonSchema = z.object({
  name: z.string().optional(),
  private: z.boolean().optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  // A `bin` that is one path names no command: it is read as none
  bin: z.record(z.string(), z.string()).optional().catch(undefined),
})

const WORKSPACE_FILE = 'pnpm-workspace.yaml'

/** What marks the copy of its functions that fitness's setup writes into each project. */
const FITNESS_COPY_MARKER = 'fitness.copy.json'

export class PnpmWorkspace implements WorkspacePort {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  listPackages(): Array<WorkspacePackage> {
    const workspaceFile = join(this.root, WORKSPACE_FILE)

    if (!existsSync(workspaceFile)) return []
    const patterns =
      workspaceSchema.parse(parse(readFileSync(workspaceFile, 'utf8'))).packages ?? []
    const excluded = new Set(
      patterns
        .filter((pattern) => pattern.startsWith('!'))
        .flatMap((pattern) => this.findFolders(pattern.slice(1))),
    )
    const folders = patterns
      .filter((pattern) => !pattern.startsWith('!'))
      .flatMap((pattern) => this.findFolders(pattern))
      .filter((folder) => !excluded.has(folder))
      .filter((folder) => !existsSync(join(this.root, folder, FITNESS_COPY_MARKER)))

    return ['.', ...new Set(folders)].map((path) => this.readPackage(path))
  }

  /** The folders a pattern matches that hold a package.json, outside node_modules. */
  findFolders(pattern: string): Array<string> {
    return globSync(`${pattern.replace(/\/+$/, '')}/package.json`, {
      cwd: this.root,
      exclude: (path) => path.includes('node_modules'),
    })
      .map((file) => file.replace(/\/?package\.json$/, '') || '.')
      .filter((folder) => folder !== '.')
      .sort()
  }

  readPackage(path: string): WorkspacePackage {
    const manifest = packageJsonSchema.parse(
      JSON.parse(readFileSync(join(this.root, path, 'package.json'), 'utf8')),
    )

    return {
      name: manifest.name,
      path,
      isPrivate: manifest.private === true,
      scripts: Object.keys(manifest.scripts ?? {}),
      bin: manifest.bin ?? {},
    }
  }
}
