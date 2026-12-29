/**
 * What each file of a project leads to when it runs: the files it imports and those it starts, read
 * from its text alone, so what a test reaches costs one scan of each file, and no compiler program.
 */
import { posix } from 'node:path'

import { listLoadedModules } from '#/helpers/list-loaded-modules/list-loaded-modules'
import { listNamedPaths } from '#/helpers/list-named-paths/list-named-paths'
import { createFindPackageFolder } from '#/helpers/package-folders/package-folders'
import { isOtherLanguageProgram, isScript } from '#/helpers/program-files/program-files'
import type { ResolveModules } from '#/helpers/resolve-modules/resolve-modules'
import type { PackageManifest } from '#/runner/check/check'

/** A file of the project, its path from the root and its text. */
export type GraphFile = { readonly path: string; readonly text: string }

// The modules by which a file starts another as a process
const STARTS_PROCESS = /^(?:node:)?(?:child_process|worker_threads)$/

/** What a run that starts at a file of the project loads or starts in turn. */
export interface SourceGraph {
  /** Each file it leads to, the start among them. */
  readonly listReached: (start: string) => ReadonlySet<string>
  /** The files a file imports. */
  readonly listImported: (path: string) => ReadonlyArray<string>
  /** The files that import a file when they run. */
  readonly listImporters: (path: string) => ReadonlyArray<string>
}

// The paths a program of another language names in its text, whatever comes before each: a script
// beside it written after "$(dirname "$0")" is named by its own name
const listWrittenPaths = (text: string): Array<string> => [
  ...(text.match(/[\w.@+/-]*\.\w+/g) ?? []).map((word) => word.replace(/^\/+/, '')),
  // A Python script imports the module beside it by its name
  ...[...text.matchAll(/^\s*(?:import|from)\s+([\w.]+)/gm)].map(
    ([, name = '']) => `${name.replaceAll('.', '/')}.py`,
  ),
]

// The files a path of the build may stand for, the sources it was compiled from: src/migrate.ts for
// dist/migrate.js; the path itself for any other
const listSources = (path: string, folder: string): Array<string> => {
  if (!path.startsWith(`${folder}dist/`)) return [path]
  const source = `${folder}src/${path.substring(`${folder}dist/`.length)}`.replace(
    /(?:\.d)?\.([cm]?)[jt]s(x?)$/,
    '',
  )

  return ['.ts', '.tsx', '.mts', '.cts'].map((extension) => `${source}${extension}`)
}

/**
 * What each file of a project leads to.
 *
 * @param files - The project's files.
 * @param packages - The project's packages, each its folder and its package.json.
 * @param resolveModules - Resolves the modules a source loads to files of the project.
 */
export const createSourceGraph = (
  files: ReadonlyArray<GraphFile>,
  packages: ReadonlyArray<PackageManifest>,
  resolveModules: ResolveModules,
): SourceGraph => {
  const fileByPath = new Map(files.map((file) => [file.path, file]))
  const findPackageFolder = createFindPackageFolder(packages)

  // The files of the project among those a path of a package's build or a source's names
  const findSources = (path: string): Array<string> =>
    listSources(path, findPackageFolder(path)).filter((source) => fileByPath.has(source))

  // Each script's imports, read once
  const importsByPath = new Map(
    files
      .filter(({ path }) => isScript(path))
      .map(({ path, text }) => {
        // A run erases what names types alone
        const specifiers = listLoadedModules(path, text)
          .filter(({ isType }) => !isType)
          .map(({ specifier }) => specifier)

        return [
          path,
          {
            imported: resolveModules(path, specifiers).flatMap(findSources),
            startsProcess: specifiers.some((specifier) => STARTS_PROCESS.test(specifier)),
          },
        ] as const
      }),
  )

  // The files that can start a process: those that load the module for it, and those that import them
  const importersByPath = Map.groupBy(
    [...importsByPath].flatMap(([importer, { imported }]) =>
      imported.map((path) => ({ importer, path })),
    ),
    ({ path }) => path,
  )
  const starters = new Set(
    [...importsByPath].filter(([, { startsProcess }]) => startsProcess).map(([path]) => path),
  )

  // A set gives the members added while it is read
  for (const path of starters)
    for (const { importer } of importersByPath.get(path) ?? []) starters.add(importer)

  // The files a source names, each from its folder, its package's or the project's root
  const findNamed = (path: string, names: ReadonlyArray<string>): Array<string> => {
    const own = findPackageFolder(path)

    return names.flatMap((name) =>
      [posix.dirname(path), own, '.'].flatMap((folder) => findSources(posix.join(folder, name))),
    )
  }

  const listNext = ({ path, text }: GraphFile): Array<string> => {
    if (isOtherLanguageProgram({ path, text })) return findNamed(path, listWrittenPaths(text))
    const imported = importsByPath.get(path)?.imported ?? []
    const isStarter = starters.has(path)

    // A page is opened by its path from any source, with no process of the source's own
    if (!isStarter && !text.includes('.html')) return [...imported]
    const named = listNamedPaths(path, text)

    return [
      ...imported,
      ...findNamed(path, isStarter ? named : named.filter((name) => name.endsWith('.html'))),
    ]
  }

  // What each start leads to, followed once whoever asks again
  const reachedByStart = new Map<string, ReadonlySet<string>>()
  const listImported = (path: string): ReadonlyArray<string> =>
    importsByPath.get(path)?.imported ?? []

  return {
    listImported,
    listImporters: (path) => (importersByPath.get(path) ?? []).map(({ importer }) => importer),
    listReached: (start) => {
      const known = reachedByStart.get(start)

      if (known !== undefined) return known
      const reached = new Set([start])

      reachedByStart.set(start, reached)

      for (const path of reached) {
        const file = fileByPath.get(path)

        for (const next of file === undefined ? [] : listNext(file)) reached.add(next)
      }

      return reached
    },
  }
}
