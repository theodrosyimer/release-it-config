/**
 * The scope a work tree's changes need (prd.json fitness/runner/changed-run): contexts talk only
 * through contracts/, so a change scopes its own context, and widens only where something reaches
 * into what changed.
 */
import type { ImportTarget } from '@thyi/affected-files'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { findContext, getContextHomes } from '#/runner/project-contexts/project-contexts'

/** What the scope is derived from, each path from the project's root. */
export type ScopeSources = {
  readonly changed: ReadonlyArray<string>
  /** Each context's folder. */
  readonly contexts: ReadonlyArray<string>
  /** Each workspace package's folder. */
  readonly packages: ReadonlyArray<string>
  /** The packages that may wire a context's handlers. */
  readonly compositionRoots: ReadonlyArray<string>
  /** The files context independence's pending list names as reaching another context. */
  readonly pendingReaches: ReadonlyArray<string>
  /**
   * The files that import a file of each target, one list per target in its order: called once
   * per run, with every target, so each file is read once whatever the number of changes.
   */
  readonly findImporters: (
    targets: ReadonlyArray<ImportTarget>,
  ) => ReadonlyArray<ReadonlyArray<string>>
}

// The folders beside the contexts every one of them shares: a change there reaches every context
const SHARED_FOLDERS = ['core', 'shared']

// A test file, the only importer a context's infrastructure/ may have in another context
const TEST_FILE = /\.test\.tsx?$/

// What one changed file scopes: its folders, and the folder whose importers it adds, if any
type FileScope = { readonly folders: Array<string>; readonly target?: string }

const getFileScope = (path: string, sources: ScopeSources): FileScope => {
  const context = findContext(sources.contexts, path)

  if (context !== undefined) {
    const [layer = ''] = path.substring(context.length + 1).split('/')

    // A slice's handler may be wired by any app, which the context rule does not cover, or by the
    // package that holds it when it composes its own contexts
    const roots = sources.compositionRoots.filter(
      (root) => root.startsWith('apps/') || isInScope([root], context),
    )

    return {
      folders: layer === 'slices' ? [context, ...roots] : [context],
      target: `${context}/${layer}`,
    }
  }
  // Beside the contexts, their shared code reaches every context of its src/, and is read with them
  const [shared] = getContextHomes(sources.contexts)
    .flatMap((home) => SHARED_FOLDERS.map((name) => ({ home, folder: `${home}/${name}` })))
    .filter(({ folder }) => path.startsWith(`${folder}/`))

  if (shared !== undefined)
    return {
      folders: [
        shared.folder,
        ...sources.contexts.filter((folder) => isInScope([shared.home], folder)),
      ],
    }

  // Elsewhere, the package that holds it, the deepest when packages nest; a single package's root,
  // at `.`, holds every file; the file itself when no package holds it
  const holder = sources.packages
    .filter((folder) => isInScope([folder], path))
    .toSorted((first, second) => second.length - first.length)[0]

  return { folders: [holder ?? path] }
}

/**
 * The folders a run on the changes reads.
 *
 * @param sources - The changed files and the project's layout.
 * @returns Each folder once, in code-unit order.
 */
export const deriveScope = (sources: ScopeSources): Array<string> => {
  const scopes = sources.changed.map((path) => getFileScope(path, sources))
  const reaches = new Set(sources.pendingReaches)
  // Each changed folder once: twenty changes to one contracts/ look its importers up once
  const targets = [
    ...new Set(scopes.flatMap(({ target }) => (target === undefined ? [] : [target]))),
  ].map((folder): ImportTarget => ({
    folder,
    // Who may reach the changed layer: any context through its contracts/, a test through its
    // infrastructure/, and a pending reach through the rest
    accepts: folder.endsWith('/contracts')
      ? () => true
      : folder.endsWith('/infrastructure')
        ? (file) => TEST_FILE.test(file)
        : (file) => reaches.has(file),
  }))
  const importers = targets.length === 0 ? [] : sources.findImporters(targets)

  return [
    ...new Set([
      ...scopes.flatMap(({ folders }) => folders),
      ...importers.flat().flatMap((file) => findContext(sources.contexts, file) ?? []),
    ]),
  ].toSorted()
}
