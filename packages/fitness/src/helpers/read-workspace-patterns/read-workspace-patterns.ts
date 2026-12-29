/**
 * The folders `pnpm-workspace.yaml` lists, as pnpm reads its patterns: a pattern led by `!` excludes what
 * it matches, and `.` is the root.
 */
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { parse } from 'yaml'
import { z } from 'zod'

import { isCopy } from '#/helpers/copy-marker/copy-marker'
import { isLeftOut } from '#/helpers/left-out-folders/left-out-folders'

// A file with nothing under `packages:` lists none, as an empty one does
const workspaceSchema = z
  .object({ packages: z.array(z.string().min(1)).nullish() })
  .nullish()
  .transform((workspace) => workspace?.packages ?? [])

/** The patterns of a workspace, those it excludes without their `!`. */
export type WorkspacePatterns = {
  readonly included: ReadonlyArray<string>
  readonly excluded: ReadonlyArray<string>
}

/**
 * The patterns of the workspace at a root; none when it holds no workspace file, or one that lists no
 * package.
 *
 * @param root - The project's root.
 */
export const readWorkspacePatterns = (root: string): WorkspacePatterns => {
  const path = join(root, 'pnpm-workspace.yaml')
  const patterns = workspaceSchema.parse(existsSync(path) ? parse(readFileSync(path, 'utf8')) : {})

  return {
    included: patterns.filter((pattern) => !pattern.startsWith('!')),
    excluded: patterns
      .filter((pattern) => pattern.startsWith('!'))
      .map((pattern) => pattern.substring(1)),
  }
}

/**
 * The folders a workspace's patterns match, with a package.json or not, each from the root, in code-unit
 * order: the setup's copy of the functions left out, and the folders the run leaves out.
 *
 * @param root - The project's root.
 * @param patterns - The patterns of its workspace.
 */
export const listWorkspaceFolders = (
  root: string,
  { included, excluded }: WorkspacePatterns,
): Array<string> =>
  [
    // globSync matches no folder for `.`, the root
    ...(included.includes('.') ? ['.'] : []),
    // globSync reads no `!` pattern: pnpm's exclusions are its exclude
    ...globSync(
      included.filter((pattern) => pattern !== '.'),
      { cwd: root, exclude: excluded },
    ),
  ]
    .filter((folder) => statSync(join(root, folder)).isDirectory())
    .filter((folder) => !isCopy(root, folder) && !isLeftOut(root, folder))
    .sort()
