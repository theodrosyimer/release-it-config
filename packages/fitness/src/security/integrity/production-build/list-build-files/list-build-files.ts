/**
 * The files a build compiles, as tsc would: those its configuration selects, then those their
 * imports bring back, whatever it excludes. No compiler program is built: each file is parsed, and
 * TypeScript resolves its imports.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

import * as ts from 'typescript'

/**
 * A file a build compiles, from the project's root; importedBy, the first file that imports it, when
 * the configuration does not select it.
 */
export type BuildFile = { readonly path: string; readonly importedBy?: string }

/** Lists the files of a build, by its configuration's path from the project's root. */
export type ListBuildFiles = (path: string) => ReadonlyArray<BuildFile>

/**
 * The files of a package its build compiles.
 *
 * @param root - The project's root.
 * @param path - The build's tsconfig, from the root.
 */
export const listBuildFiles = (root: string, path: string): Array<BuildFile> => {
  const configuration = join(root, path)
  const folder = dirname(configuration)
  const config: unknown = ts.readConfigFile(configuration, (file) => ts.sys.readFile(file)).config
  const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, folder)

  // The files of the package a file imports; a declaration or an installed package's is no source
  const listImported = (file: string): Array<string> =>
    ts.preProcessFile(readFileSync(file, 'utf8')).importedFiles.flatMap(({ fileName }) => {
      const resolved = ts.resolveModuleName(
        fileName,
        file,
        options,
        ts.sys,
        undefined,
        undefined,
        ts.ModuleKind.ESNext,
      ).resolvedModule

      return resolved !== undefined &&
        !resolved.isExternalLibraryImport &&
        resolved.resolvedFileName.startsWith(`${folder}/`) &&
        !resolved.resolvedFileName.endsWith('.d.ts')
        ? [resolved.resolvedFileName]
        : []
    })
  const importerByFile = new Map<string, string | undefined>(
    fileNames.map((file) => [file, undefined]),
  )

  // A Map is walked in the order its entries come, those added on the way included
  for (const [file] of importerByFile)
    for (const imported of listImported(file))
      if (!importerByFile.has(imported)) importerByFile.set(imported, file)

  return [...importerByFile].map(([file, importer]) => ({
    path: relative(root, file),
    ...(importer !== undefined && { importedBy: relative(root, importer) }),
  }))
}
