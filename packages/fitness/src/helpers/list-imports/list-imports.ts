/**
 * The files of the project a source imports, whatever form the import takes: the modules oxc's parser
 * finds in it, each the file oxc's resolver gives, those that import types alone among them and marked.
 */
import { posix } from 'node:path'

import { z } from 'zod'

import { listLoadedModules } from '#/helpers/list-loaded-modules/list-loaded-modules'
import { createFindPackageFolder } from '#/helpers/package-folders/package-folders'
import { getResolveModules } from '#/helpers/resolve-modules/resolve-modules'
import type { PackageManifest } from '#/runner/check/check'

/** An import that reaches a file of the project. */
export type ProjectImport = {
  /** The file it reaches, from the project's root; one no file on disk answers for is taken for a .ts. */
  readonly file: string
  /** The same file without its extension. */
  readonly target: string
  /** The module as the source writes it. */
  readonly module: string
  readonly line: number
  /** Whether it imports types alone. */
  readonly isType: boolean
}

const manifestSchema = z.object({ name: z.string().optional() })

// The file a specifier names when no file on disk answers for it, a member the project has not
// installed among them: a relative path, the package's own #/ or @/, or a member by its name; none for
// a package the workspace does not hold
const getNamedPath = (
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

    return name !== undefined && `${specifier}/`.startsWith(`${name}/`)
  })
  const name = owner && manifestSchema.parse(owner.manifest).name

  // A member named alone is its entry
  return (
    owner && name && posix.join(owner.path, 'src', specifier.substring(name.length + 1) || 'index')
  )
}

const EXTENSION = /\.[cm]?[jt]sx?$/

// The source of a file of a package's build: src/booking/request.ts for dist/booking/request.js
const getSource = (path: string, findPackageFolder: (path: string) => string): string => {
  const folder = findPackageFolder(path)

  return path.startsWith(`${folder}dist/`)
    ? `${folder}src/${path.substring(`${folder}dist/`.length).replace(EXTENSION, '.ts')}`
    : path
}

/**
 * The files of the project a source imports, re-exports, requires or loads with import().
 *
 * @param source - A source, its path from the project's root.
 * @param packages - The project's packages, each its folder and its package.json.
 */
export const listImports = (
  { path, text }: { readonly path: string; readonly text: string },
  packages: ReadonlyArray<PackageManifest>,
): Array<ProjectImport> => {
  const resolveModules = getResolveModules()
  const findPackageFolder = createFindPackageFolder(packages)

  return listLoadedModules(path, text).flatMap(({ specifier, isType, line }) => {
    const [resolved] = resolveModules?.(path, [specifier]) ?? []

    // An installed package is no file of the project
    if (resolved !== undefined && /(?:^|\/)(?:\.\.|node_modules)\//.test(resolved)) return []
    const named =
      resolved === undefined
        ? getNamedPath(path, specifier, packages)
        : getSource(resolved, findPackageFolder)

    if (named === undefined) return []
    const file = resolved !== undefined || EXTENSION.test(named) ? named : `${named}.ts`

    return [{ file, target: file.replace(EXTENSION, ''), module: specifier, line, isType }]
  })
}
