/**
 * The scope a work tree's changes need (prd.json fitness/runner/changed-run): contexts talk only
 * through contracts/, so a change scopes its own context, and widens only where something reaches
 * into what changed.
 */
import type { ImportTarget } from '@thyi/affected-files'

/** What the scope is derived from, each path from the project's root. */
export type ScopeSources = {
  readonly changed: ReadonlyArray<string>
  readonly contextHomes: ReadonlyArray<string>
  /** Each context, a folder of a context home. */
  readonly contexts: ReadonlyArray<string>
  /** Each workspace package's folder. */
  readonly packages: ReadonlyArray<string>
  /** The app that wires every context's handlers. */
  readonly compositionRoot: string
  /** The files a workspace-architecture pending list names as reaching another context. */
  readonly pendingReaches: ReadonlyArray<string>
  /**
   * The files that import a file of each target, one list per target in its order: called once
   * per run, with every target, so each file is read once whatever the number of changes.
   */
  readonly findImporters: (
    targets: ReadonlyArray<ImportTarget>,
  ) => ReadonlyArray<ReadonlyArray<string>>
}

// The folders of a context home every context shares: a change there reaches every context
const SHARED_FOLDERS = ['core', 'shared']

// A test file, the only importer a context's infrastructure/ may have in another context
const TEST_FILE = /\.test\.tsx?$/

// The context of a file under a context home, none for a file outside every home
const findContext = (path: string, sources: ScopeSources): Array<string> =>
  sources.contextHomes.flatMap((home) =>
    path.startsWith(`${home}/`) ? [`${home}/${path.substring(home.length + 1).split('/')[0]}`] : [],
  )

// What one changed file scopes: its folders, and the folder whose importers it adds, if any
type FileScope = { readonly folders: Array<string>; readonly target?: string }

const getFileScope = (path: string, sources: ScopeSources): FileScope => {
  const home = sources.contextHomes.find((candidate) => path.startsWith(`${candidate}/`))

  if (home === undefined) {
    // Outside every context home, the package that holds it, the deepest when packages nest; a
    // single package's root, at `.`, holds every file
    const holder = sources.packages
      .filter((folder) => folder === '.' || path.startsWith(`${folder}/`))
      .toSorted((first, second) => second.length - first.length)[0]

    return { folders: holder === undefined ? [] : [holder] }
  }
  const [folder = '', layer = ''] = path.substring(home.length + 1).split('/')

  if (SHARED_FOLDERS.includes(folder))
    return { folders: sources.contexts.filter((context) => context.startsWith(`${home}/`)) }

  const context = `${home}/${folder}`

  // A slice's handler is wired by the composition root, which the context rule does not cover
  return {
    folders: layer === 'slices' ? [context, sources.compositionRoot] : [context],
    target: `${context}/${layer}`,
  }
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
      ...importers.flat().flatMap((file) => findContext(file, sources)),
    ]),
  ].toSorted()
}
