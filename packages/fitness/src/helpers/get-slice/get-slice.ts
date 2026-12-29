/** The slice of a context a file sits in. */
import { findContext } from '#/runner/project-contexts/project-contexts'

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

/**
 * The slice a file sits in, `<context>/slices/<slice>/…`; none for any other file.
 *
 * @param contexts - The project's contexts, each from its root.
 * @param path - A file, from the project's root.
 */
export const getSlice = (contexts: ReadonlyArray<string>, path: string): SlicePlace | undefined => {
  const context = findContext(contexts, path)

  if (context === undefined) return undefined
  const [layer, name = '', ...file] = path.substring(context.length + 1).split('/')

  return layer !== 'slices' || file.length === 0
    ? undefined
    : { context, folder: `${context}/slices/${name}`, name, file: file.join('/') }
}
