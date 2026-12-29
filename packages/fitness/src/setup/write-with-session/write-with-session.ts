/**
 * The withSession helper a project with a backend app is given (prd.json fitness/setup/with-session;
 * code-architecture, BACKEND APP RULES): fitness's own, type-checked here against its eleven
 * cases, written under each context home's core/types beside the SessionUserId brand it imports,
 * which fitness writes there too.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { ships } from '#/helpers/package-facts/package-facts'
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import { findCompositionRoots } from '#/runner/project-composition/project-composition'
import { findContexts, getContextHomes } from '#/runner/project-contexts/project-contexts'
import { FITNESS_ROOT } from '#/setup/copy-functions/copy-functions'

// The helper and the brand in fitness, and the import of the brand there and in a project
const HELPER_SOURCE = 'src/setup/with-session/with-session.ts'
const BRAND_SOURCE = 'src/setup/session-user-id/session-user-id.ts'
const FITNESS_BRAND = "'#/setup/session-user-id/session-user-id'"
const PROJECT_BRAND = "'#/core/types/session-user-id'"

// What a written file says first, naming the file of fitness it is written from
const getHeader = (source: string): string =>
  [
    '// Written by fitness project setup, from fitness: change it there and run the setup again,',
    `// never here (${source} in the fitness repository).`,
  ].join('\n')

// The header every setup wrote, those from before its command was a noun and a verb included
const WRITTEN_BY_SETUP = /^\/\/ Written by fitness (?:project )?setup, from fitness:/

// The two files, by their name under a context home's core/types
const HELPER_NAME = 'with-session.ts'
const BRAND_NAME = 'session-user-id.ts'

const getCoreTypePath = (home: string, name: string): string => `${home}/core/types/${name}`

// A backend app, a NestJS app (code-architecture, Backend app)
const isBackendApp = ships('@nestjs/core')

// The src/ folders that hold the contexts of a project one of whose composition roots is a backend
// app; none for any other project
const listHomes = (root: string): Array<string> => {
  const packages = readPackages(root)
  const roots = findCompositionRoots(packages)

  return packages.some((applied) => roots.includes(applied.path) && isBackendApp(applied))
    ? getContextHomes(findContexts(packages).contexts)
    : []
}

// Writes one file under a context home's core/types, its header first; returns its path
const writeCoreType = (root: string, home: string, name: string, source: string, text: string) => {
  const path = getCoreTypePath(home, name)

  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), `${getHeader(source)}\n${text}`)

  return path
}

/**
 * The files of the two a project holds that no setup wrote: a run would replace them.
 *
 * @param root - The project's root.
 * @returns Their paths, from the root; none for a project with no backend app.
 */
export const listOwnSessionFiles = (root: string): Array<string> =>
  listHomes(root)
    .flatMap((home) => [HELPER_NAME, BRAND_NAME].map((name) => getCoreTypePath(home, name)))
    .filter(
      (path) =>
        existsSync(join(root, path)) &&
        !WRITTEN_BY_SETUP.test(readFileSync(join(root, path), 'utf8')),
    )

/**
 * Writes the helper and the brand it imports into a project with a backend app, one of its
 * composition roots a NestJS app: one copy of each per context home, so no package imports another's (owner,
 * 2026-12-14).
 *
 * @param root - The project's root.
 * @returns The paths written, from the root; none for a project with no backend app.
 */
export const writeWithSession = (root: string): ReadonlyArray<string> => {
  const helper = readFileSync(join(FITNESS_ROOT, HELPER_SOURCE), 'utf8').replace(
    FITNESS_BRAND,
    PROJECT_BRAND,
  )
  const brand = readFileSync(join(FITNESS_ROOT, BRAND_SOURCE), 'utf8')

  return listHomes(root).flatMap((home) => [
    writeCoreType(root, home, HELPER_NAME, HELPER_SOURCE, helper),
    writeCoreType(root, home, BRAND_NAME, BRAND_SOURCE, brand),
  ])
}
