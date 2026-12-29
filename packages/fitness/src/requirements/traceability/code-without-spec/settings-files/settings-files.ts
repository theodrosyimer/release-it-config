/**
 * The files that hold settings alone, which a tool reads and no test runs: a default export and no
 * function, imported by no code of the project's own, by another settings file at most.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isTestCodeInAnyLanguage } from '#/helpers/is-test-code/is-test-code'

// A default export, one of another module's among them
const isDefaultExport = (node: ts.Node): boolean =>
  ts.isExportAssignment(node) || (ts.isExportSpecifier(node) && node.name.text === 'default')

// A default export, and no function: a class holds one at least, its constructor or a method
const holdsSettings = (path: string, text: string): boolean => {
  if (!/\bexport\b[^;]*?\bdefault\b/.test(text)) return false
  const nodes = collectNodes(ts.createSourceFile(path, text, ts.ScriptTarget.Latest))

  return nodes.some(isDefaultExport) && !nodes.some(ts.isFunctionLike)
}

/**
 * Whether a file holds settings alone.
 *
 * @param textByPath - The text of each file of the project.
 * @param listImporters - The files that import a file.
 */
export const createIsSettings = (
  textByPath: ReadonlyMap<string, string>,
  listImporters: (path: string) => ReadonlyArray<string>,
): ((path: string) => boolean) => {
  const isSettings = (path: string, above: ReadonlyArray<string>): boolean =>
    above.includes(path) ||
    (holdsSettings(path, textByPath.get(path) ?? '') &&
      listImporters(path)
        .filter((importer) => !isTestCodeInAnyLanguage(importer))
        .every((importer) => isSettings(importer, [...above, path])))

  return (path) => isSettings(path, [])
}
