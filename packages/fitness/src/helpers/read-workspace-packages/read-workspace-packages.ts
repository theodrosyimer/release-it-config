/**
 * What the checks need of each package the workspace declares, read from the disk: the packages
 * are those `pnpm-workspace.yaml` names, `<folder>/*` expanded to the folders holding a
 * `package.json` (deploy-platform's packages/gates, where it comes from).
 */
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { parse } from 'yaml'
import { z } from 'zod'

import { isCopy } from '#/helpers/copy-marker/copy-marker'

/** The script that writes a package's recorded contract (rules/package-contract-and-its-reference.md). */
export const RECORD_SCRIPT_PATH = 'scripts/record-public-contract.ts'

/** A package's recorded contract, the JSON Schema its record script writes (the same rule). */
export const RECORD_PATH = 'src/architecture/public-contract.schema.json'

export type PackageFacts = {
  /** The package's folder, from the repository's root. */
  path: string
  name: string
  /** `package.json`'s `exports`, as written. */
  exports: unknown
  /** Every module the record script imports or re-exports, as written; none when it has no script. */
  recordScriptSpecifiers: Array<string> | undefined
}

const workspaceSchema = z.object({ packages: z.array(z.string().min(1)).default([]) })
const packageJsonSchema = z.object({ name: z.string().min(1), exports: z.unknown().optional() })

/** Every module a file imports or re-exports, as written. */
const getModuleSpecifiers = (path: string): Array<string> => {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest)

  return source.statements.flatMap((statement) => {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return []
    const specifier = statement.moduleSpecifier

    return specifier !== undefined && ts.isStringLiteral(specifier) ? [specifier.text] : []
  })
}

const readPackage = (root: string, path: string): PackageFacts => {
  const folder = join(root, path)
  const { name, exports } = packageJsonSchema.parse(
    JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')),
  )
  const recordScript = join(folder, RECORD_SCRIPT_PATH)

  return {
    path,
    name,
    exports,
    recordScriptSpecifiers: existsSync(recordScript)
      ? getModuleSpecifiers(recordScript)
      : undefined,
  }
}

/**
 * The members `pnpm-workspace.yaml` lists, as pnpm reads its patterns: a pattern led by `!`
 * excludes what it matches, and `.` is the root. None when the project holds no workspace file or
 * it lists no packages.
 *
 * @param root - The project's root.
 * @returns Each member's folder that holds a package.json, from the root, the setup's copy of
 *   the functions left out, in code-unit order.
 */
export const listWorkspaceMembers = (root: string): Array<string> => {
  const path = join(root, 'pnpm-workspace.yaml')
  const { packages } = workspaceSchema.parse(
    existsSync(path) ? parse(readFileSync(path, 'utf8')) : {},
  )
  // globSync reads no `!` pattern: pnpm's exclusions are its exclude
  const excluded = packages
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => pattern.substring(1))
  const included = packages.filter((pattern) => !pattern.startsWith('!'))
  // globSync matches no folder for `.`, the root
  const listed = [
    ...(included.includes('.') ? ['.'] : []),
    ...globSync(
      included.filter((pattern) => pattern !== '.'),
      { cwd: root, exclude: excluded },
    ),
  ]

  return listed
    .filter((member) => existsSync(join(root, member, 'package.json')) && !isCopy(root, member))
    .sort()
}

/**
 * The packages of the workspace at a root, sorted by path.
 *
 * @param root - The workspace's root folder, holding `pnpm-workspace.yaml`.
 * @returns What the checks need of each package, the setup's copy of the functions left out; the
 *   root, at `.`, when it is a single package.
 */
export const readWorkspacePackages = (root: string): Array<PackageFacts> => {
  const members = listWorkspaceMembers(root)

  // A single package lists no member but the copy: its root is its one package
  if (members.length === 0 && existsSync(join(root, 'package.json')))
    return [readPackage(root, '.')]

  return members.map((path) => readPackage(root, path))
}
