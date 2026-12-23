/** Where a file imports a name from, read by the functions that judge a library's calls. */
import * as ts from 'typescript'

/**
 * The module a file imports a name from, and the name it has there; none for a name the file does
 * not import by name.
 *
 * @param file - A parsed source.
 * @param name - The name as the file uses it.
 */
export const findImport = (
  file: ts.SourceFile,
  name: string,
): { readonly module: string; readonly name: string } | undefined => {
  const imported = file.statements.filter(ts.isImportDeclaration).flatMap((statement) => {
    const bindings = statement.importClause?.namedBindings

    return bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      ts.isStringLiteral(statement.moduleSpecifier)
      ? bindings.elements.map((element) => ({
          module: statement.moduleSpecifier.getText(file).slice(1, -1),
          local: element.name.text,
          name: (element.propertyName ?? element.name).text,
        }))
      : []
  })
  const found = imported.find(({ local }) => local === name)

  return found && { module: found.module, name: found.name }
}
