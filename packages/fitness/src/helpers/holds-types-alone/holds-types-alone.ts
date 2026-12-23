/** Whether a source declares types and no value, read by the functions that look for folds. */
import * as ts from 'typescript'

const isType = (statement: ts.Statement): boolean =>
  ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)

/**
 * Whether a source holds types alone: a type or an interface, and beside them nothing but imports.
 *
 * @param text - The source's text.
 */
export const holdsTypesAlone = (text: string): boolean => {
  const { statements } = ts.createSourceFile('source.ts', text, ts.ScriptTarget.Latest)

  return (
    statements.some(isType) &&
    statements.every((statement) => isType(statement) || ts.isImportDeclaration(statement))
  )
}
