/**
 * Context independence (prd.json fitness/maintainability/modularity/context-independence): no file of a
 * context reaches another context but through its contracts/, nor does the code every context shares, so
 * a context changes its inside with no other code changing.
 */
import { posix } from 'node:path'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listImports } from '#/helpers/list-imports/list-imports'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'
import { findContext, getContextHomes } from '#/runner/project-contexts/project-contexts'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const CONTEXT_INDEPENDENCE_RULES = [
  'maintainability/modularity/context-independence/reach-into-another-context',
  'maintainability/modularity/context-independence/pending-entry-fixed',
  'maintainability/modularity/context-independence/no-source-file-read',
] as const

type ContextIndependenceRule = (typeof CONTEXT_INDEPENDENCE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (context-independence.decisions.json, checklist-characteristic).
 */
export const CONTEXT_INDEPENDENCE_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/context-independence/reach-into-another-context': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/context-independence/pending-entry-fixed': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/context-independence/no-source-file-read': [
    'maintainability.modularity',
  ],
} as const satisfies Record<ContextIndependenceRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const CONTEXT_INDEPENDENCE_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the contexts', emptyScenarios: ['A workspace with no context'] },
  { input: 'the imports', emptyScenarios: ['The context-privacy rule classifies nothing'] },
  { input: 'the pending list', emptyScenarios: ["A reach into another context's contracts"] },
] as const

export interface ContextIndependenceInput extends JudgedInput<ContextIndependenceRule> {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the note's section that states the rule
const SEE_RULE = 'code-architecture, Slice Rules, "Only contracts are shared"'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'reach-into-another-context': "no import reaches a context's file" } as const

type ContentRule = keyof typeof NOTHING_READ

// The folder of its context a file sits in, `domain/`
const getLayer = (context: string, file: string): string =>
  file.substring(context.length + 1).replace(/\/.*$/, '/')

// A context as a failure names it to a file: by its folder's name when both sit in one src/, else by its
// folder from the root, two packages' contexts of one name being two contexts
const nameContext = (path: string, context: string): string => {
  const home = posix.dirname(context)

  return path.startsWith(`${home}/`) ? posix.basename(context) : context
}

// Whether a file is code every context shares: in the core/ or the shared/ beside the contexts, or in the
// core/ of a src/ that is a context; a file of a context's own shared/ is that context's
const isSharedCode = (contexts: ReadonlyArray<string>, path: string): boolean =>
  findContext(contexts, path) === undefined &&
  getContextHomes(contexts).some((home) =>
    ['core', 'shared'].some((folder) => path.startsWith(`${home}/${folder}/`)),
  )

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { contexts, packages }: ContextIndependenceInput,
): Judgement<ContentRule> => {
  // The imports that reach a file of a context, its own among them
  const classified = sources.flatMap((source) =>
    listImports(source, packages).flatMap(({ file }) => {
      const context = findContext(contexts, file)

      return context === undefined
        ? []
        : [{ path: source.path, context, layer: getLayer(context, file) }]
    }),
  )
  const reaches = classified
    .filter(({ path, context }) => {
      const own = findContext(contexts, path)

      if (own !== undefined) return own !== context

      // Any other file in no context wires them: a composition root, a package's entry
      return isSharedCode(contexts, path) && !path.endsWith('.test.ts')
    })
    .filter(({ layer }) => layer !== 'contracts/')
    .filter(({ path, layer }) => layer !== 'infrastructure/' || !path.endsWith('.test.ts'))
    .map(({ path, context, layer }) => ({ path, context: nameContext(path, context), layer }))
  // One failure per file and layer it reaches, however many of the layer's files it imports
  const breaches = new Map(
    reaches.map((reach) => [`${reach.path} ${reach.context}/${reach.layer}`, reach]),
  )

  return {
    breaches: [...breaches.values()].map(({ path, context, layer }) => ({
      rule: 'reach-into-another-context',
      path,
      ...(isSharedCode(contexts, path)
        ? {
            problem: `it reaches into ${context}/${layer}, a context's internals, from code every context shares`,
            fix: `move what needs it into ${context}/, or import it from ${context}/contracts/`,
          }
        : {
            problem: `it reaches into ${context}/${layer}, another context's internals`,
            fix: `import what it needs from ${context}/contracts/`,
          }),
      see: SEE_RULE,
    })),
    unread: classified.length > 0 ? [] : ['reach-into-another-context'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkContextIndependence = (input: ContextIndependenceInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/context-independence',
      characteristicsByRule: CONTEXT_INDEPENDENCE_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
