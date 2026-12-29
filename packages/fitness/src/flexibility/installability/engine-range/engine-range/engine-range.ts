/**
 * Engine range (prd.json fitness/flexibility/installability/engine-range): A package's engines.node allows no version of Node that one of its dependencies refuses.
 */
import { z } from 'zod'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { isRangeWithin } from '#/helpers/node-range/node-range'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type { ReadInstalledManifest } from '#/helpers/read-installed-manifest/read-installed-manifest'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ENGINE_RANGE_RULES = [
  'flexibility/installability/engine-range/range-not-covered',
  'flexibility/installability/engine-range/pending-entry-fixed',
  'flexibility/installability/engine-range/no-package-read',
] as const

type EngineRangeRule = (typeof ENGINE_RANGE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (engine-range.decisions.json, checklist-characteristic).
 */
export const ENGINE_RANGE_CHARACTERISTICS_BY_RULE = {
  'flexibility/installability/engine-range/range-not-covered': ['flexibility.installability'],
  'flexibility/installability/engine-range/pending-entry-fixed': ['flexibility.installability'],
  'flexibility/installability/engine-range/no-package-read': ['flexibility.installability'],
} as const satisfies Record<EngineRangeRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ENGINE_RANGE_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no package.json'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface EngineRangeInput extends JudgedInput<EngineRangeRule> {
  /** An installed package's package.json, as a file of the project resolves it. */
  readonly readManifest: ReadInstalledManifest
}

// Where each failure sends its reader: the verified claim the rule rests on
const SEE_RULE =
  'packages/fitness/src/flexibility/installability/engine-range/engine-range/engine-range.decisions.json, rule-source'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'range-not-covered': 'no package.json says which Node it runs on, by engines.node',
} as const

type ContentRule = keyof typeof NOTHING_READ

const manifestSchema = z.object({
  engines: z.object({ node: z.string().optional() }).optional(),
  dependencies: z.record(z.string(), z.string()).default({}),
})

type Manifest = z.infer<typeof manifestSchema>

const readNodeRange = (manifest: Manifest): string | undefined => manifest.engines?.node

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { readManifest }: EngineRangeInput,
): Judgement<ContentRule> => {
  const manifests = sources.map(({ path, text }) => ({
    path,
    manifest: manifestSchema.parse(parseJson(text)),
  }))
  const root = manifests.find(({ path }) => path === 'package.json')
  // A package that says nothing runs on what the root says
  const ranged = manifests.flatMap(({ path, manifest }) => {
    const range = readNodeRange(manifest) ?? (root && readNodeRange(root.manifest))

    return range === undefined ? [] : [{ path, manifest, range }]
  })

  return {
    breaches: ranged.flatMap(({ path, manifest, range }) =>
      Object.entries(manifest.dependencies)
        .filter(([, version]) => !version.startsWith('workspace:'))
        .flatMap(([name]) => {
          const installed = readManifest(path, name)
          const needed =
            installed === undefined
              ? undefined
              : manifestSchema.pick({ engines: true }).safeParse(installed).data?.engines?.node

          // A range that cannot be read is not judged
          return needed === undefined || isRangeWithin(range, needed) !== false
            ? []
            : [
                {
                  rule: 'range-not-covered',
                  path,
                  problem: `its engines.node, ${range}, allows a Node that ${name} refuses: it needs ${needed}`,
                  fix: `narrow engines.node to versions within ${needed}`,
                  see: SEE_RULE,
                },
              ]
        }),
    ),
    unread: ranged.length > 0 ? [] : ['range-not-covered'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkEngineRange = (input: EngineRangeInput): CheckResult =>
  judgeFiles(
    {
      name: 'flexibility/installability/engine-range',
      characteristicsByRule: ENGINE_RANGE_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-package-read',
        problem: 'the check read no package.json: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
