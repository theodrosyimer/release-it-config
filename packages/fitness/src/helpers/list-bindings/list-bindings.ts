/** The names a file's imports bind, read by the functions that judge a library's calls. */
import * as ts from 'typescript'

/**
 * A name a file imports: its module, the export it is (`default`, `*` for the whole module), and
 * the name the file gives it.
 */
export type Binding = { readonly module: string; readonly exported: string; readonly local: string }

/**
 * Every name the imports of a file bind; a side-effect import binds none.
 *
 * @param file - A parsed source.
 */
export const listBindings = (file: ts.SourceFile): Array<Binding> =>
  file.statements.filter(ts.isImportDeclaration).flatMap(({ importClause, moduleSpecifier }) => {
    if (importClause === undefined || !ts.isStringLiteral(moduleSpecifier)) return []
    const module = moduleSpecifier.text
    const { name, namedBindings } = importClause

    return [
      ...(name === undefined ? [] : [{ module, exported: 'default', local: name.text }]),
      ...(namedBindings !== undefined && ts.isNamespaceImport(namedBindings)
        ? [{ module, exported: '*', local: namedBindings.name.text }]
        : []),
      ...(namedBindings !== undefined && ts.isNamedImports(namedBindings)
        ? namedBindings.elements.map((element) => ({
            module,
            exported: (element.propertyName ?? element.name).text,
            local: element.name.text,
          }))
        : []),
    ]
  })
