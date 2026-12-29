/**
 * The copy of the functions a project runs (prd.json fitness/setup/copy): `packages/fitness`, a
 * private workspace package holding what the functions read when they run, its manifest, and the
 * marker that says the setup wrote it.
 */
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

import { parse } from 'yaml'
import { z } from 'zod'

import { COPY_MARKER } from '#/helpers/copy-marker/copy-marker'
import { COPY_FOLDER } from '#/helpers/copy-record/copy-record'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { FUNCTION_NAMES } from '#/runner/fitness-config/fitness-config'
import type { FunctionName } from '#/runner/fitness-config/fitness-config'

/** This checkout, the fitness a setup copies. */
export const FITNESS_ROOT = join(import.meta.dirname, '../../..')

const fitnessManifestSchema = z.object({
  version: z.string(),
  dependencies: z.record(z.string(), z.string()),
  engines: z.object({ node: z.string() }),
})

// A file the functions read when they run: a source file but a test or a fixture, a decisions file
// (the review reminder's last review), and the slice layout the context layout check reads
const isShipped = (path: string): boolean => {
  // src/architecture/ checks this repository alone
  if (!path.startsWith('src/') || path.startsWith('src/architecture/')) return false

  if (path.endsWith('.ts')) return !path.endsWith('.test.ts') && !path.endsWith('.fixture.ts')

  return path.endsWith('.decisions.json') || path.endsWith('/slice-layout.json')
}

const workspaceCatalogSchema = z.object({ catalog: z.record(z.string(), z.string()).default({}) })

// The numbers of an exact version or of a caret or tilde range: 2.5.5, ^2.5.5
const parseVersion = (version: string): Array<number> =>
  version
    .replace(/^[\^~]/, '')
    .split('.')
    .map(Number)

// Whether a catalog's version is the one the functions were tested with, or a later one of its major
const isRecentEnough = (pinned: string, needed: string): boolean => {
  const [major, minor = 0, patch = 0] = parseVersion(pinned)
  const [neededMajor, neededMinor = 0, neededPatch = 0] = parseVersion(needed)

  return (
    major === neededMajor &&
    (minor > neededMinor || (minor === neededMinor && patch >= neededPatch))
  )
}

// Each dependency from the project's catalog when the version it pins is recent enough, so a second
// run never fights the project's pins; at fitness's own version otherwise
const pinDependencies = (
  root: string,
  dependencies: Readonly<Record<string, string>>,
): Record<string, string> => {
  const path = join(root, 'pnpm-workspace.yaml')
  // A single package may hold no workspace file, so no catalog
  const { catalog } = workspaceCatalogSchema.parse(
    existsSync(path) ? parse(readFileSync(path, 'utf8')) : {},
  )

  return Object.fromEntries(
    Object.entries(dependencies).map(([name, version]) => [
      name,
      isRecentEnough(catalog[name] ?? '', version) ? 'catalog:' : version,
    ]),
  )
}

// A value as a JSON file's text, the way the project's formatter leaves it
const toJson = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/** What a copy holds: fitness's version, and the text of each file, its path from the copy's folder. */
export type Copy = { readonly version: string; readonly files: ReadonlyMap<string, string> }

/**
 * The copy of the functions a project needs, with the runner, the helpers and the setup.
 *
 * @param root - The project's root.
 * @param functions - The functions the project needs: the others' folders are left out.
 */
export const composeCopy = (root: string, functions: ReadonlyArray<FunctionName>): Copy => {
  const leftOut = FUNCTION_NAMES.filter((name) => !functions.includes(name))
  const isLeftOut = (path: string): boolean =>
    leftOut.some((name) => path.startsWith(`src/${name}/`))
  const { version, dependencies, engines } = fitnessManifestSchema.parse(
    JSON.parse(readFileSync(join(FITNESS_ROOT, 'package.json'), 'utf8')),
  )

  return {
    version,
    files: new Map([
      ...listFilesOnDisk(FITNESS_ROOT)
        .filter((path) => isShipped(path) && !isLeftOut(path))
        .map((path) => [path, readFileSync(join(FITNESS_ROOT, path), 'utf8')] as const),
      [
        'package.json',
        toJson({
          name: '@repo/fitness',
          version,
          private: true,
          type: 'module',
          imports: { '#/*': './src/*.ts' },
          bin: { fitness: './src/runner/command-line/command-line.cli.ts' },
          dependencies: pinDependencies(root, dependencies),
          // The functions use the global Temporal: pnpm install names a project on a Node without it
          engines,
        }),
      ],
    ]),
  }
}

/** Whether a project's copy holds the files of the one given and no other, its node_modules aside. */
export const holdsCopy = (root: string, { files }: Copy): boolean => {
  const folder = join(root, COPY_FOLDER)
  const held = globSync(['src/**/*', '*'], { cwd: folder, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .filter((path) => path !== COPY_MARKER)

  return (
    held.length === files.size &&
    held.every((path) => readFileSync(join(folder, path), 'utf8') === files.get(path))
  )
}

/**
 * Writes a copy into a project, marked as the setup's.
 *
 * @param root - The project's root.
 * @param copy - The copy.
 */
export const writeCopy = (root: string, { version, files }: Copy): void => {
  const folder = join(root, COPY_FOLDER)

  // The copy is fitness's alone: a second run leaves nothing of the first but what it writes again
  rmSync(folder, { recursive: true, force: true })

  for (const [path, text] of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }

  writeFileSync(join(folder, COPY_MARKER), toJson({ version }))
}
