/**
 * Where a project's bounded contexts are (prd.json fitness/runner/project-contexts), found by their
 * location alone: no file is opened, and no configuration names a folder.
 */
import { posix } from 'node:path'

import type { Notice, Package } from '#/runner/check/check'

/** The rules of this finder, each notice's stable id. */
export const PROJECT_CONTEXTS_RULES = ['runner/project-contexts/folder-is-no-context'] as const

/** The inputs this finder reads, each with the scenarios where it reads nothing. */
export const PROJECT_CONTEXTS_INPUTS = [
  { input: "the packages' files", emptyScenarios: ['A package with no src/'] },
] as const

/** What the packages' paths say of the contexts, each a folder from the project's root. */
export type ProjectContexts = {
  readonly contexts: ReadonlyArray<string>
  /** The folders beside a context that are none, so no rule on a context reads them. */
  readonly beside: ReadonlyArray<string>
}

// What makes a folder a context, the first folder or file of a path inside it
const MARKER = /^(?:(?:slices|contracts)\/|glossary\.json$)/

// What makes a package's src/ its one context
const SOURCE_MARKER = /^(?:slices|contracts)\//

// The folders of a src/ no context holds, whether src/ holds contexts or is one
const OUTSIDE_CONTEXTS: ReadonlySet<string> = new Set(['core', 'architecture'])

// The folders beside the contexts of a src/ that are never one; the shared/ of a src/ that is a
// context is that context's own
const NON_CONTEXTS: ReadonlySet<string> = new Set([...OUTSIDE_CONTEXTS, 'shared'])

const findPackageContexts = ({ path, files }: Package): ProjectContexts => {
  const source = path === '.' ? 'src' : `${path}/src`
  const inside = files
    .filter((file) => file.startsWith(`${source}/`))
    .map((file) => file.substring(source.length + 1))

  if (inside.some((file) => SOURCE_MARKER.test(file))) return { contexts: [source], beside: [] }
  const placed = inside
    .map((file) => file.split('/'))
    .filter(([folder = '', ...rest]) => rest.length > 0 && !NON_CONTEXTS.has(folder))
    .map(([folder, ...rest]) => ({ folder: `${source}/${folder}`, rest: rest.join('/') }))
  const contexts = new Set(
    placed.filter(({ rest }) => MARKER.test(rest)).map(({ folder }) => folder),
  )
  const beside = new Set(
    placed.map(({ folder }) => folder).filter((folder) => !contexts.has(folder)),
  )

  // A src/ with no context has no folder beside one
  return { contexts: [...contexts], beside: contexts.size === 0 ? [] : [...beside] }
}

/**
 * The contexts of a project.
 *
 * @param packages - The project's packages, each with its own files.
 */
export const findContexts = (packages: ReadonlyArray<Package>): ProjectContexts => {
  // An app composes the contexts and holds none
  const found = packages.filter(({ path }) => !path.startsWith('apps/')).map(findPackageContexts)

  return {
    contexts: found.flatMap(({ contexts }) => contexts),
    beside: found.flatMap(({ beside }) => beside),
  }
}

/**
 * The notices of the folders beside a context that are none.
 *
 * @param found - What the packages' paths say of the contexts.
 */
export const getBesideNotices = ({ beside }: ProjectContexts): Array<Notice> =>
  beside.map((path) => ({
    rule: 'runner/project-contexts/folder-is-no-context',
    path,
    message:
      'it holds no slices/, contracts/ or glossary.json, so it is no context: no rule on a context reads it',
  }))

// Whether a context is a package's src/, never a folder under it
const isSource = (context: string): boolean => context === 'src' || context.endsWith('/src')

/**
 * The src/ folders the contexts sit in, which hold the core/ and the shared/ no context owns.
 *
 * @param contexts - The project's contexts, each from its root.
 */
export const getContextHomes = (contexts: ReadonlyArray<string>): Array<string> => [
  ...new Set(contexts.map((context) => (isSource(context) ? context : posix.dirname(context)))),
]

/**
 * The context a file is in; none for a file outside every context, and, where a package's src/ is
 * its context, for its core/, its architecture/ and the files directly in src/.
 *
 * @param contexts - The project's contexts, each from its root.
 * @param path - A file, from the root.
 */
export const findContext = (contexts: ReadonlyArray<string>, path: string): string | undefined => {
  const context = contexts.find((folder) => path.startsWith(`${folder}/`))

  if (context === undefined || !isSource(context)) return context
  const [folder = '', ...inside] = path.substring(context.length + 1).split('/')

  return inside.length === 0 || OUTSIDE_CONTEXTS.has(folder) ? undefined : context
}
