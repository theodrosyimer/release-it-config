import * as ts from 'typescript'
/**
 * Manifest import (prd.json fitness/reliability/faultlessness/manifest-import): No source imports <package>/package.json from a package whose exports do not list it, since Node then finds no module.
 */
import { z } from 'zod'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { ReadInstalledManifest } from '#/helpers/read-installed-manifest/read-installed-manifest'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const MANIFEST_IMPORT_RULES = [
  'reliability/faultlessness/manifest-import/manifest-not-exported',
  'reliability/faultlessness/manifest-import/pending-entry-fixed',
  'reliability/faultlessness/manifest-import/no-source-file-read',
] as const

type ManifestImportRule = (typeof MANIFEST_IMPORT_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (manifest-import.decisions.json, checklist-characteristic).
 */
export const MANIFEST_IMPORT_CHARACTERISTICS_BY_RULE = {
  'reliability/faultlessness/manifest-import/manifest-not-exported': ['reliability.faultlessness'],
  'reliability/faultlessness/manifest-import/pending-entry-fixed': ['reliability.faultlessness'],
  'reliability/faultlessness/manifest-import/no-source-file-read': ['reliability.faultlessness'],
} as const satisfies Record<ManifestImportRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const MANIFEST_IMPORT_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface ManifestImportInput extends JudgedInput<ManifestImportRule> {
  /** An installed package's package.json, as a file of the project resolves it. */
  readonly readManifest: ReadInstalledManifest
}

// Where each failure sends its reader: the verified claim the rule rests on
const SEE_RULE =
  'packages/fitness/src/reliability/faultlessness/manifest-import/manifest-import/manifest-import.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'manifest-not-exported': 'no source imports a package.json by the name of its package',
} as const

type ContentRule = keyof typeof NOTHING_READ

const MANIFEST = './package.json'

// A bare specifier of a manifest, its package first: zod/package.json, @nestjs/core/package.json
const MANIFEST_SPECIFIER = /^(@[^/]+\/[^/]+|[^./@#][^/]*)\/package\.json$/

const LOADERS: ReadonlySet<string> = new Set(['require', 'require.resolve', 'import.meta.resolve'])

const exportsSchema = z.object({ exports: z.unknown().optional() })
const subpathsSchema = z.record(z.string(), z.unknown())

// The module specifier a node loads, when it loads one
const getSpecifier = (node: ts.Node): ts.Node | undefined => {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier

  return ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword || LOADERS.has(node.expression.getText()))
    ? node.arguments[0]
    : undefined
}

// The packages whose manifest a file loads by name
const findManifests = (file: ts.SourceFile): Array<{ node: ts.Node; name: string }> =>
  collectNodes(file).flatMap((node) => {
    const specifier = getSpecifier(node)
    const name =
      specifier !== undefined && ts.isStringLiteralLike(specifier)
        ? MANIFEST_SPECIFIER.exec(specifier.text)?.[1]
        : undefined

    return name === undefined ? [] : [{ node, name }]
  })

// The files an entry of exports names, whatever its conditions
const getTargets = (entry: unknown): Array<string> => {
  if (typeof entry === 'string') return [entry]
  const conditions = subpathsSchema.safeParse(entry)

  return conditions.success ? Object.values(conditions.data).flatMap(getTargets) : []
}

// Whether a package lets its manifest be imported: with no exports, or an entry that reaches it
const exportsManifest = (manifest: unknown): boolean => {
  const { exports: entries } = exportsSchema.parse(manifest)

  if (entries === undefined) return true
  const subpaths = subpathsSchema.safeParse(entries)

  if (!subpaths.success) return false

  return Object.entries(subpaths.data).some(
    ([subpath, entry]) =>
      subpath === MANIFEST ||
      (subpath === './*' &&
        getTargets(entry).some((target) => target.replace('*', 'package.json') === MANIFEST)),
  )
}

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { readManifest }: ManifestImportInput,
): Judgement<ContentRule> => {
  const imports = sources
    .filter(({ text }) => text.includes('/package.json'))
    .map(parseSource)
    .flatMap(({ path, file }) =>
      findManifests(file).map(({ node, name }) => ({ path, line: getLine(file, node), name })),
    )

  return {
    breaches: imports
      .map((loaded) => ({ ...loaded, manifest: readManifest(loaded.path, loaded.name) }))
      .filter(({ manifest }) => manifest !== undefined && !exportsManifest(manifest))
      .map(({ path, line, name }) => ({
        rule: 'manifest-not-exported',
        path,
        problem: `line ${String(line)} imports ${name}/package.json, which ${name} does not export: Node finds no such module`,
        fix: `import it by a relative path into node_modules/${name}, with { type: 'json' }`,
        see: SEE_RULE,
      })),
    unread: imports.length > 0 ? [] : ['manifest-not-exported'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkManifestImport = (input: ManifestImportInput): CheckResult =>
  judgeFiles(
    {
      name: 'reliability/faultlessness/manifest-import',
      characteristicsByRule: MANIFEST_IMPORT_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
