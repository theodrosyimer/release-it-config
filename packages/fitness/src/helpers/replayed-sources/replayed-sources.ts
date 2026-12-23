/**
 * The sources whose XState machines are rebuilt from their events, read by
 * security/integrity/pure-rehydration and security/integrity/replayable-machine: every one that
 * imports xstate, but a test and a frontend, which runs its machine live.
 */
import * as ts from 'typescript'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { JudgedFile } from '#/helpers/judge-files/judge-files'
import { shipsReact } from '#/helpers/package-facts/package-facts'
import { parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import type { PackageManifest } from '#/runner/check/check'

const TEST = /\.test\.tsx?$/

// The folders of a frontend's code (code-architecture, Option A and Option B): a slice's or a
// context's frontend/, the screens, and packages/frontend
const FRONTEND = /(?:^|\/)(?:frontend|screens)\//

// The package that holds a file: the deepest one, so a member before the root
const findPackage = (
  packages: ReadonlyArray<PackageManifest>,
  path: string,
): PackageManifest | undefined =>
  packages
    .filter((candidate) => isInScope([candidate.path], path))
    .toSorted((left, right) => right.path.length - left.path.length)
    .at(0)

const isFrontend = (packages: ReadonlyArray<PackageManifest>, path: string): boolean => {
  const holder = findPackage(packages, path)

  return FRONTEND.test(path) || (holder !== undefined && shipsReact(holder))
}

/** Whether a statement imports from xstate itself, never from one of its other packages. */
export const isXStateImport = (statement: ts.Statement): statement is ts.ImportDeclaration =>
  ts.isImportDeclaration(statement) &&
  ts.isStringLiteral(statement.moduleSpecifier) &&
  statement.moduleSpecifier.text === 'xstate'

/**
 * The parsed sources that import xstate, less the tests and the frontends.
 *
 * @param sources - The project's sources.
 * @param packages - The project's packages, which tell a frontend apart.
 */
export const getReplayedSources = (
  sources: ReadonlyArray<JudgedFile>,
  packages: ReadonlyArray<PackageManifest>,
): Array<ParsedSource> =>
  sources
    // A text that never names xstate is not parsed
    .filter(({ text }) => text.includes('xstate'))
    .filter(({ path }) => !TEST.test(path) && !isFrontend(packages, path))
    .map(parseSource)
    .filter(({ file }) => file.statements.some(isXStateImport))
