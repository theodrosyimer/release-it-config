/**
 * Slice independence (prd.json fitness/maintainability/modularity/slice-independence): No file of a slice imports another slice's files, but an automation a view's query, an automation or a translation the command it sends, and the HTTP and WebSocket DTOs.
 */

import { getSlice } from '#/helpers/get-slice/get-slice'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listImports } from '#/helpers/list-imports/list-imports'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const SLICE_INDEPENDENCE_RULES = [
  'maintainability/modularity/slice-independence/reach-into-another-slice',
  'maintainability/modularity/slice-independence/pending-entry-fixed',
  'maintainability/modularity/slice-independence/no-source-file-read',
] as const

type SliceIndependenceRule = (typeof SLICE_INDEPENDENCE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (slice-independence.decisions.json, checklist-characteristic).
 */
export const SLICE_INDEPENDENCE_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/slice-independence/reach-into-another-slice': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-independence/pending-entry-fixed': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-independence/no-source-file-read': [
    'maintainability.modularity',
  ],
} as const satisfies Record<SliceIndependenceRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const SLICE_INDEPENDENCE_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface SliceIndependenceInput extends JudgedInput<SliceIndependenceRule> {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the note that states the rule
const SEE_RULE = 'code-architecture, SLICES'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'reach-into-another-slice': 'no context home holds a slice' } as const

type ContentRule = keyof typeof NOTHING_READ

const DTO = /\.(?:http|ws)\.dto$/
// A view's table, whose second consumer table-consumers reports with the fix it needs
const TABLE = '.table'
const PROCESSOR = /\.(?:reactor|react)\.ts$/

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { contexts, packages }: SliceIndependenceInput,
): Judgement<ContentRule> => {
  const files = sources.flatMap((source) => {
    const slice = getSlice(contexts, source.path)

    return slice === undefined ? [] : [{ source, slice }]
  })
  // The slices that react to an event: an automation or a translation
  const processors = new Set(
    files.filter(({ source }) => PROCESSOR.test(source.path)).map(({ slice }) => slice.folder),
  )

  return {
    breaches: files.flatMap(({ source, slice }) =>
      listImports(source, packages).flatMap(({ target, line, isType }) => {
        const reached = getSlice(contexts, target)

        if (
          reached === undefined ||
          reached.context !== slice.context ||
          reached.folder === slice.folder ||
          DTO.test(target) ||
          target.endsWith(TABLE)
        )
          return []
        const isAllowed =
          processors.has(slice.folder) &&
          (/\.(?:query|command)$/.test(target) || (isType && /\.(?:decide|project)$/.test(target)))

        return isAllowed
          ? []
          : [
              {
                rule: 'reach-into-another-slice',
                path: source.path,
                problem: `line ${String(line)} imports ${reached.name}/${reached.file}, a file of another slice: neither slice can be deleted or rebuilt alone`,
                fix: 'copy what it needs into this slice, or share it from the domain when both must follow one rule',
                see: SEE_RULE,
              },
            ]
      }),
    ),
    unread: files.length > 0 ? [] : ['reach-into-another-slice'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkSliceIndependence = (input: SliceIndependenceInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/slice-independence',
      characteristicsByRule: SLICE_INDEPENDENCE_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
