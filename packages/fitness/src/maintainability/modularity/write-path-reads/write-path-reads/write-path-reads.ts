/**
 * Write path reads (prd.json fitness/maintainability/modularity/write-path-reads): No file of a slice's write path, its command, decide, evolve or handler, imports a read model's query or table: a decision rests on the stream, never on a projection that may be behind.
 */

import { getSlice } from '#/helpers/get-slice/get-slice'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listImports } from '#/helpers/list-imports/list-imports'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const WRITE_PATH_READS_RULES = [
  'maintainability/modularity/write-path-reads/read-model-on-the-write-path',
  'maintainability/modularity/write-path-reads/pending-entry-fixed',
  'maintainability/modularity/write-path-reads/no-source-file-read',
] as const

type WritePathReadsRule = (typeof WRITE_PATH_READS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (write-path-reads.decisions.json, checklist-characteristic).
 */
export const WRITE_PATH_READS_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/write-path-reads/read-model-on-the-write-path': [
    'maintainability.modularity',
    'security.integrity',
  ],
  'maintainability/modularity/write-path-reads/pending-entry-fixed': ['maintainability.modularity'],
  'maintainability/modularity/write-path-reads/no-source-file-read': ['maintainability.modularity'],
} as const satisfies Record<WritePathReadsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const WRITE_PATH_READS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface WritePathReadsInput extends JudgedInput<WritePathReadsRule> {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the note that states the rule
const SEE_RULE =
  'read-model invariants note (20260825021920), §2.3, No read model on the write path'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'read-model-on-the-write-path': 'no slice holds a command, decide, evolve or handler file',
} as const

type ContentRule = keyof typeof NOTHING_READ

const WRITE_PATH = /\.(?:command|decide|evolve|handler)\.ts$/
const READ_MODEL = /([^/]+\.(?:query|table))$/

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { contexts, packages }: WritePathReadsInput,
): Judgement<ContentRule> => {
  const written = sources.filter(
    ({ path }) => WRITE_PATH.test(path) && getSlice(contexts, path) !== undefined,
  )

  return {
    breaches: written.flatMap((source) =>
      listImports(source, packages).flatMap(({ target, line }) => {
        const model = READ_MODEL.exec(target)?.[1]

        return model === undefined
          ? []
          : [
              {
                rule: 'read-model-on-the-write-path',
                path: source.path,
                problem: `line ${String(line)} imports ${model}, a read model: the decision may rest on a projection that is behind the stream`,
                fix: "decide on the stream's own state, or check it afterwards in a react and compensate",
                see: SEE_RULE,
              },
            ]
      }),
    ),
    unread: written.length > 0 ? [] : ['read-model-on-the-write-path'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkWritePathReads = (input: WritePathReadsInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/write-path-reads',
      characteristicsByRule: WRITE_PATH_READS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
