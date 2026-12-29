/**
 * The files of a project as the check judges them (prd.json
 * fitness/requirements/traceability/code-without-spec): each one git lists, the text of those that may
 * hold code or a spec read, and any other known by its first bytes alone.
 */
import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'

import { dropCopies } from '#/helpers/copy-marker/copy-marker'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { isOtherLanguageProgram, isScript } from '#/helpers/program-files/program-files'
import { readText as readTextOnce } from '#/helpers/read-text/read-text'
import type { ProjectFile } from '#/requirements/traceability/code-without-spec/list-code/list-code'

const SPEC_FILES = ['prd.json', 'tsconfig.build.json']

const isRead = (path: string): boolean =>
  isScript(path) ||
  isOtherLanguageProgram({ path, text: '' }) ||
  path.endsWith('.html') ||
  SPEC_FILES.includes(posix.basename(path))

// Whether a file starts with #!; a file the process may not open, such as a key, is no program
const startsWithShebang = (file: string): boolean => {
  try {
    const descriptor = openSync(file, 'r')
    const start = Buffer.alloc(2)

    readSync(descriptor, start)
    closeSync(descriptor)

    return start.toString() === '#!'
  } catch {
    return false
  }
}

/**
 * Every file git lists under a root, the setup's copy left out.
 *
 * @param root - The project's root, inside a git work tree.
 * @param readText - How a file's text is read: a port, so a test can count the files read.
 */
export const readProjectFiles = (
  root: string,
  readText: (file: string) => string = readTextOnce,
): Array<ProjectFile> =>
  dropCopies(listFilesOnDisk(root))
    .toSorted()
    .map((path) => {
      const file = join(root, path)

      if (isRead(path)) return { path, text: readText(file), isExecutable: false }
      // git lists a link to a folder too, and a pipe: neither is a program
      const stats = statSync(file)

      if (!stats.isFile()) return { path, text: '', isExecutable: false }

      return {
        path,
        text: startsWithShebang(file) ? readText(file) : '',
        isExecutable: (stats.mode & 0o111) !== 0,
      }
    })
