/**
 * The files of the project a source imports, read from its syntax alone: a relative path, the
 * package's own #/ or @/, or another package of the workspace by its name.
 */
import { posix } from 'node:path'

import * as ts from 'typescript'
import { z } from 'zod'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { getLine } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import type { PackageManifest } from '#/runner/check/check'

/** An import that reaches a file of the project. */
export type ProjectImport = {
  /** The file it reaches, from the project's root, without its extension. */
  readonly target: string
  readonly line: number
  /** Whether it imports types alone. */
  readonly isType: boolean
}

const manifestSchema = z.object({ name: z.string().optional() })

// The file a specifier names, from the project's root; none for a package the workspace does not hold
const resolveTarget = (
  importer: string,
  specifier: string,
  packages: ReadonlyArray<PackageManifest>,
): string | undefined => {
  if (specifier.startsWith('.')) return posix.join(posix.dirname(importer), specifier)

  if (/^[#@]\//.test(specifier)) {
    // The package's own source folder: what comes before its first src/
    const source = /^(?:.*?\/)?src\//.exec(importer)?.[0]

    return source && `${source}${specifier.substring(2)}`
  }
  const owner = packages.find(({ manifest }) => {
    const { name } = manifestSchema.parse(manifest)

    return name !== undefined && specifier.startsWith(`${name}/`)
  })
  const name = owner && manifestSchema.parse(owner.manifest).name

  return owner && name && posix.join(owner.path, 'src', specifier.substring(name.length + 1))
}

// The specifier a node loads, and whether it loads types alone
const getLoaded = (
  node: ts.Node,
): { readonly specifier: ts.Node; readonly isType: boolean } | undefined => {
  if (ts.isImportDeclaration(node)) {
    const { importClause, moduleSpecifier } = node
    const bindings = importClause?.namedBindings
    const isType =
      importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      (importClause?.name === undefined &&
        bindings !== undefined &&
        ts.isNamedImports(bindings) &&
        bindings.elements.length > 0 &&
        bindings.elements.every((element) => element.isTypeOnly))

    return { specifier: moduleSpecifier, isType }
  }

  if (ts.isExportDeclaration(node))
    return node.moduleSpecifier && { specifier: node.moduleSpecifier, isType: node.isTypeOnly }

  const [argument] = ts.isCallExpression(node) ? node.arguments : []

  return ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword &&
    argument !== undefined
    ? { specifier: argument, isType: false }
    : undefined
}

/**
 * The files of the project a source imports, re-exports or loads with import().
 *
 * @param source - A parsed source.
 * @param packages - The project's packages, each its folder and its package.json.
 */
export const listImports = (
  { path, file }: ParsedSource,
  packages: ReadonlyArray<PackageManifest>,
): Array<ProjectImport> =>
  collectNodes(file).flatMap((node) => {
    const loaded = getLoaded(node)

    if (loaded === undefined || !ts.isStringLiteralLike(loaded.specifier)) return []
    const target = resolveTarget(path, loaded.specifier.text, packages)

    return target === undefined
      ? []
      : [
          {
            target: target.replace(/\.(?:[cm]?[jt]s|tsx)$/, ''),
            line: getLine(file, node),
            isType: loaded.isType,
          },
        ]
  })
