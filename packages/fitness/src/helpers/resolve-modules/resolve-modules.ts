/**
 * The files of the project the modules a source loads are, resolved by oxc as a run resolves them: a
 * relative path, the package's own imports, the paths of its tsconfig.json, and another package of the
 * workspace by its name and its exports.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { realpathSync } from 'node:fs'
import { join, relative } from 'node:path'

import { ResolverFactory } from 'oxc-resolver'
import type { NapiResolveOptions } from 'oxc-resolver'

import { createRunMemory } from '#/helpers/run-memory/run-memory'

/** Resolves the modules a source loads: a port, so a function is tested with no file on disk. */
export type ResolveModules = (
  importer: string,
  specifiers: ReadonlyArray<string>,
) => ReadonlyArray<string>

const OPTIONS: NapiResolveOptions = {
  tsconfig: 'auto',
  extensions: ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'],
  // A source names the file its build writes, './a.js' for a.ts
  extensionAlias: {
    '.js': ['.ts', '.tsx', '.js', '.jsx'],
    '.mjs': ['.mts', '.mjs'],
    '.cjs': ['.cts', '.cjs'],
  },
}

// What a run offers the maps of a package, a file written once per platform among them
const CONDITIONS = ['browser', 'react-native', 'import', 'require', 'node', 'default']

const buildResolver = (root: string): ResolveModules => {
  // The resolver answers real paths, and a root may be reached through a link, as macOS's /tmp is
  const realRoot = realpathSync(root)
  const base = new ResolverFactory({ ...OPTIONS, conditionNames: CONDITIONS })
  // One resolver per list of the project's own conditions, on one cache
  const byConditions = new Map<string, ResolverFactory>()

  return (importer, specifiers) => {
    const file = join(realRoot, importer)
    const custom = base.findTsconfigSync(file)?.tsconfig.compilerOptions.customConditions ?? []
    const key = custom.join('\n')
    const resolver =
      byConditions.get(key) ??
      base.cloneWithOptions({ ...OPTIONS, conditionNames: [...custom, ...CONDITIONS] })

    byConditions.set(key, resolver)

    return specifiers.flatMap((specifier) => {
      const { path } = resolver.resolveFileSync(file, specifier)

      return path === undefined ? [] : [relative(realRoot, path)]
    })
  }
}

// The resolver of the check run in progress, by the project's root: its functions share its cache
const remember = createRunMemory<ResolveModules>()

/**
 * A resolver of the modules the sources of a project load, each file from the root; a module that is no
 * file of the project, an installed package among them, gives a path outside it or none.
 *
 * @param root - The project's root.
 */
export const createResolveModules = (root: string): ResolveModules =>
  remember(root, () => buildResolver(root))

// The root of the project the function in progress judges
const roots = new AsyncLocalStorage<string>()

/**
 * Runs a function on a project: the modules its sources load are resolved from the project's root.
 *
 * @param root - The project's root.
 * @param run - The function's run.
 */
export const resolveFrom = async <Result>(
  root: string,
  run: () => Promise<Result>,
): Promise<Result> => roots.run(root, run)

/**
 * The resolver of the project the function in progress judges; none for a function given its sources
 * with no project on disk, as a unit test gives them.
 */
export const getResolveModules = (): ResolveModules | undefined => {
  const root = roots.getStore()

  return root === undefined ? undefined : createResolveModules(root)
}
