/**
 * Which files of a project hold code of its own, by what each is and holds, whatever its language and
 * wherever it sits (prd.json fitness/requirements/traceability/code-without-spec).
 */
import { posix } from 'node:path'

import * as ts from 'typescript'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { isTestCodeInAnyLanguage } from '#/helpers/is-test-code/is-test-code'
import { isOtherLanguageProgram, isScript } from '#/helpers/program-files/program-files'
import { createIsLeftOut } from '#/requirements/traceability/code-without-spec/build-exclusions/build-exclusions'

/** A file of the project: its path from the root, its text, and whether git records it as executable. */
export type ProjectFile = {
  readonly path: string
  readonly text: string
  readonly isExecutable: boolean
}

// A repository held in memory, which the frontend's container alone uses, for a demo
const DEMO_FAKE = /(?:^|\/)in-memory-[^/]+$/

// A statement a run does nothing at: types, imports, and the re-exports of another module's code
const isInert = (statement: ts.Statement): boolean =>
  ts.isTypeAliasDeclaration(statement) ||
  ts.isInterfaceDeclaration(statement) ||
  ts.isImportDeclaration(statement) ||
  ts.isExportDeclaration(statement)

const holdsBehavior = ({ path, text }: ProjectFile): boolean =>
  !/\.d\.[cm]?ts$/.test(path) &&
  !ts.createSourceFile(path, text, ts.ScriptTarget.Latest).statements.every(isInert)

// A page whose <script> holds code of its own, neither data nor a script in another file
const holdsPageScript = ({ path, text }: ProjectFile): boolean =>
  path.endsWith('.html') && /<script(?![^>]*json)[^>]*>\s*[^\s<]/i.test(text)

const isCode = (file: ProjectFile): boolean => {
  if (isScript(file.path)) return holdsBehavior(file)

  return (
    holdsPageScript(file) ||
    isOtherLanguageProgram(file) ||
    // A git hook with no #!: no extension, and git records it as executable
    (file.isExecutable && !posix.basename(file.path).includes('.'))
  )
}

/**
 * The files that hold code a test has to reach.
 *
 * @param files - The project's files.
 * @param scope - A scoped run's folders: only what they hold is judged.
 */
export const listCode = (
  files: ReadonlyArray<ProjectFile>,
  scope?: ReadonlyArray<string>,
): Array<ProjectFile> => {
  const isLeftOut = createIsLeftOut(files)

  return files
    .filter(({ path }) => isInScope(scope, path))
    .filter(
      ({ path }) => !isTestCodeInAnyLanguage(path) && !DEMO_FAKE.test(path) && !isLeftOut(path),
    )
    .filter(isCode)
}
