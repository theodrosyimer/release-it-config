/**
 * The classes of a project's own code that extend another, read by
 * maintainability/modularity/error-parents and maintainability/modularity/error-files.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isTestCode } from '#/helpers/is-test-code/is-test-code'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'

/** A class a source declares over another: where, its name, the name it extends, and its line. */
export type Subclass = {
  readonly path: string
  readonly name: string
  readonly parent: string
  readonly line: number
}

/**
 * The classes that extend another, by the names the source writes.
 *
 * @param sources - The project's sources; its test code is left out.
 */
export const listSubclasses = (
  sources: ReadonlyArray<{ readonly path: string; readonly text: string }>,
): Array<Subclass> =>
  sources
    // A text that extends nothing is not parsed
    .filter(({ path, text }) => /\bextends\b/.test(text) && !isTestCode(path))
    .map(parseSource)
    .flatMap(({ path, file }) =>
      collectNodes(file)
        .filter(ts.isClassDeclaration)
        .flatMap(({ name, heritageClauses }) => {
          const parent = heritageClauses?.find(
            ({ token }) => token === ts.SyntaxKind.ExtendsKeyword,
          )?.types[0]?.expression

          return name !== undefined && parent !== undefined && ts.isIdentifier(parent)
            ? [{ path, name: name.text, parent: parent.text, line: getLine(file, name) }]
            : []
        }),
    )

/** Whether a class's name says it is an error. */
export const isErrorName = (name: string): boolean => /(?:Error|Exception)$/.test(name)
