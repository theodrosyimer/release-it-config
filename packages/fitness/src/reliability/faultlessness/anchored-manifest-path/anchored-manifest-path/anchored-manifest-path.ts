/**
 * Anchored manifest path (prd.json fitness/reliability/faultlessness/anchored-manifest-path): No source reads an installed package's package.json by a path relative to the working folder, since it then names the version of whatever project the command runs from.
 */

import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import { resolveConstant } from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ANCHORED_MANIFEST_PATH_RULES = [
  'reliability/faultlessness/anchored-manifest-path/working-folder-path',
  'reliability/faultlessness/anchored-manifest-path/pending-entry-fixed',
  'reliability/faultlessness/anchored-manifest-path/no-source-file-read',
] as const

type AnchoredManifestPathRule = (typeof ANCHORED_MANIFEST_PATH_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (anchored-manifest-path.decisions.json, checklist-characteristic).
 */
export const ANCHORED_MANIFEST_PATH_CHARACTERISTICS_BY_RULE = {
  'reliability/faultlessness/anchored-manifest-path/working-folder-path': [
    'reliability.faultlessness',
  ],
  'reliability/faultlessness/anchored-manifest-path/pending-entry-fixed': [
    'reliability.faultlessness',
  ],
  'reliability/faultlessness/anchored-manifest-path/no-source-file-read': [
    'reliability.faultlessness',
  ],
} as const satisfies Record<AnchoredManifestPathRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ANCHORED_MANIFEST_PATH_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type AnchoredManifestPathInput = JudgedInput<AnchoredManifestPathRule>

// Where each failure sends its reader: the verified claim the rule rests on
const SEE_RULE =
  'packages/fitness/src/reliability/faultlessness/anchored-manifest-path/anchored-manifest-path/anchored-manifest-path.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'working-folder-path': 'no source reads a package.json in node_modules',
} as const

type ContentRule = keyof typeof NOTHING_READ

// The calls that read a path, or build one, from their first argument
const READERS = /(?:^|\.)(?:readFile|readFileSync|readJson|readJsonSync|join|resolve)$/
const WORKING_FOLDER = 'process.cwd()'
const INSTALLED_MANIFEST = /^(?:\.\/)?node_modules\/.*package\.json$/

// Whether a node is the path of an installed manifest, a template's included, that starts nowhere
const isInstalledManifest = (node: ts.Node): boolean => {
  const value = resolveConstant(node)

  return (
    (ts.isStringLiteralLike(value) || ts.isTemplateExpression(value)) &&
    INSTALLED_MANIFEST.test(value.getText().slice(1, -1))
  )
}

// Whether a call reads an installed manifest from the working folder
const readsFromWorkingFolder = ({ expression, arguments: values }: ts.CallExpression): boolean => {
  const [first, second] = values

  if (first === undefined || !READERS.test(expression.getText())) return false

  return (
    isInstalledManifest(first) ||
    (first.getText() === WORKING_FOLDER && second !== undefined && isInstalledManifest(second))
  )
}

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const parsed = sources
    .filter(({ text }) => /node_modules\/.*package\.json/.test(text))
    .map(parseSource)

  return {
    breaches: parsed.flatMap(({ path, file }) =>
      collectNodes(file)
        .filter(ts.isCallExpression)
        .filter(readsFromWorkingFolder)
        .map((node) => ({
          rule: 'working-folder-path',
          path,
          problem: `line ${String(getLine(file, node))} reads an installed package.json by a path relative to the working folder: run from another one, it reads another version or none`,
          fix: 'start the path from import.meta.dirname, or resolve the package with import.meta.resolve',
          see: SEE_RULE,
        })),
    ),
    unread: parsed.length > 0 ? [] : ['working-folder-path'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkAnchoredManifestPath = (input: AnchoredManifestPathInput): CheckResult =>
  judgeFiles(
    {
      name: 'reliability/faultlessness/anchored-manifest-path',
      characteristicsByRule: ANCHORED_MANIFEST_PATH_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
