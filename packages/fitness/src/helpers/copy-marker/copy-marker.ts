/**
 * The marker of the functions' copy in a project (prd.json fitness/setup/copy): the setup writes it
 * into the copy, and every reader of a project's members leaves a member holding it out, so the
 * functions never check their own copy as the project's code.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** The file that marks a folder as the setup's copy, holding the fitness version it copied. */
export const COPY_MARKER = 'fitness.copy.json'

/**
 * Whether a workspace member is the setup's copy of the functions.
 *
 * @param root - The project's root.
 * @param member - The member's folder, from the root.
 */
export const isCopy = (root: string, member: string): boolean =>
  existsSync(join(root, member, COPY_MARKER))

/**
 * The files of a project less those of the setup's copy, the folder its marker sits in.
 *
 * @param files - The project's files, each from the root.
 */
export const dropCopies = (files: ReadonlyArray<string>): Array<string> => {
  const copies = files
    .filter((path) => path.endsWith(`/${COPY_MARKER}`))
    .map((path) => path.substring(0, path.length - COPY_MARKER.length))

  return files.filter((path) => !copies.some((copy) => path.startsWith(copy)))
}
