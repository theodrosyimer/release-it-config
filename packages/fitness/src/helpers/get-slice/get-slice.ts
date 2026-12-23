/** Where a file sits in a context home: its context, and its slice when it is in one. */

/** A slice of a context, and the file asked about inside it. */
export type SlicePlace = {
  /** The context's folder, from the project's root. */
  readonly context: string
  /** The slice's folder, from the project's root. */
  readonly folder: string
  /** The slice's name. */
  readonly name: string
  /** The file, from the slice's folder. */
  readonly file: string
}

// The folders of a context home that are no context
const NON_CONTEXTS: ReadonlySet<string> = new Set(['core', 'shared', 'architecture'])

/**
 * The folder of the context a file sits in; none for a file outside every context.
 *
 * @param contextHomes - The folders holding the contexts, each from the project's root.
 * @param path - A file, from the project's root.
 */
export const getContext = (
  contextHomes: ReadonlyArray<string>,
  path: string,
): string | undefined => {
  const home = contextHomes.find((candidate) => path.startsWith(`${candidate}/`))

  if (home === undefined) return undefined
  const [context = '', ...inside] = path.substring(home.length + 1).split('/')

  return inside.length === 0 || NON_CONTEXTS.has(context) ? undefined : `${home}/${context}`
}

/**
 * The slice a file sits in, `<context>/slices/<slice>/…`; none for any other file.
 *
 * @param contextHomes - The folders holding the contexts, each from the project's root.
 * @param path - A file, from the project's root.
 */
export const getSlice = (
  contextHomes: ReadonlyArray<string>,
  path: string,
): SlicePlace | undefined => {
  const context = getContext(contextHomes, path)

  if (context === undefined) return undefined
  const [layer, name = '', ...file] = path.substring(context.length + 1).split('/')

  return layer !== 'slices' || file.length === 0
    ? undefined
    : { context, folder: `${context}/slices/${name}`, name, file: file.join('/') }
}
