/** The names a file gives fast-check, read by the functions that judge its arbitraries. */
import * as ts from 'typescript'

/** The modules fast-check is imported from: the library, and its Vitest connector, which gives fc. */
export const FAST_CHECK_MODULES: ReadonlyArray<string> = ['fast-check', '@fast-check/vitest']

// The clauses of a file's imports of fast-check
const getImportClauses = (file: ts.SourceFile): Array<ts.ImportClause> =>
  file.statements
    .filter(ts.isImportDeclaration)
    .flatMap(({ moduleSpecifier, importClause }) =>
      importClause !== undefined &&
      ts.isStringLiteral(moduleSpecifier) &&
      FAST_CHECK_MODULES.includes(moduleSpecifier.text)
        ? [importClause]
        : [],
    )

/** The names a file gives fast-check: its default or namespace import, or fc imported by name. */
export const getFastCheckNames = (file: ts.SourceFile): Array<string> =>
  getImportClauses(file).flatMap(({ name: defaultName, namedBindings: bindings }) => [
    ...(defaultName === undefined ? [] : [defaultName.text]),
    ...(bindings !== undefined && ts.isNamespaceImport(bindings) ? [bindings.name.text] : []),
    ...(bindings !== undefined && ts.isNamedImports(bindings)
      ? bindings.elements.filter(({ name }) => name.text === 'fc').map(({ name }) => name.text)
      : []),
  ])

/**
 * The names a file gives one export of fast-check it imports by name, `timeout` or
 * `timeout as limit`.
 *
 * @param file - The parsed source.
 * @param exported - The export's own name.
 */
export const getFastCheckExportNames = (file: ts.SourceFile, exported: string): Array<string> =>
  getImportClauses(file).flatMap(({ namedBindings: bindings }) =>
    bindings !== undefined && ts.isNamedImports(bindings)
      ? bindings.elements
          .filter(({ name, propertyName }) => (propertyName ?? name).text === exported)
          .map(({ name }) => name.text)
      : [],
  )
