/**
 * The cohesion check (prd.json fitness/maintainability/modularity/cohesion; cohesion.decisions.json): every class
 * of a context's domain/, infrastructure/ or own shared/ keeps its LCOM96b below its layer's
 * limit, the architectural-boundaries note's table "Class Cohesion (LCOM96b)", measured by
 * archunit (rules/archunit-and-typescript-compiler.md).
 */
import {
  existsSync,
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

import { LCOM96b, extractClassInfo } from 'archunit'
import {
  ScriptTarget,
  type SourceFile,
  SyntaxKind,
  createSourceFile,
  isClassDeclaration,
  isPropertyDeclaration,
  isStringLiteral,
} from 'typescript'

import type { StoppedRule } from '#/helpers/apply-pending-list/apply-pending-list'
import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { AtRisk, CheckResult, Failure, Notice, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'
import { findContext, getContextHomes } from '#/runner/project-contexts/project-contexts'

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_CONFIG = 'fitness, cohesion.ts: CohesionConfiguration'

const SEE_TABLE = 'architectural-boundaries, "Class Cohesion (LCOM96b)"'

const SEE_EMPTY_MATCHES = 'fitness-functions reference, §6.2, silent passes on empty matches'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const COHESION_RULES = [
  'maintainability/modularity/cohesion/no-context-read',
  'maintainability/modularity/cohesion/context-home-without-source',
  'maintainability/modularity/cohesion/context-home-without-tsconfig',
  'maintainability/modularity/cohesion/class-above-its-limit',
  'maintainability/modularity/cohesion/class-not-measured',
  'maintainability/modularity/cohesion/pending-entry-fixed',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first (cohesion.decisions.json,
 * checklist-characteristic).
 */
export const COHESION_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/cohesion/no-context-read': ['maintainability.modularity'],
  'maintainability/modularity/cohesion/context-home-without-source': ['maintainability.modularity'],
  'maintainability/modularity/cohesion/context-home-without-tsconfig': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/cohesion/class-above-its-limit': ['maintainability.modularity'],
  'maintainability/modularity/cohesion/class-not-measured': ['maintainability.modularity'],
  'maintainability/modularity/cohesion/pending-entry-fixed': ['maintainability.modularity'],
} as const satisfies Record<CohesionRule, AtRisk>

type CohesionRule = (typeof COHESION_RULES)[number]

// Whether a rule read anything in the run, and what its notice says when it read nothing
type RuleRead = { readonly rule: CohesionRule; readonly read: boolean; readonly message: string }

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const COHESION_INPUTS = [
  { input: "the project's contexts", emptyScenarios: ['A project with no context to read'] },
  { input: 'a context home', emptyScenarios: ['A context home that holds no source file'] },
  {
    input: 'the tsconfig.json holding a home',
    emptyScenarios: ['A context home no tsconfig.json holds', 'A tsconfig.json that reads no file'],
  },
  { input: 'the pending list', emptyScenarios: ['Cohesive classes in every scored layer'] },
] as const

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<CohesionRule>

const createBreach = (
  rule: CohesionRule,
  path: string,
  problem: string,
  see: string,
  fix?: string,
): Breach => ({ rule, path, problem, ...(fix !== undefined && { fix }), see })

// The failures of the breaches, each with the characteristics its rule puts at risk
const toFailures = (breaches: ReadonlyArray<Breach>): Array<Failure> =>
  breaches.map((breach) => createRuleFailure(COHESION_CHARACTERISTICS_BY_RULE, breach))

/** What a project says of its own layout. */
export type CohesionConfiguration = {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** The failures the project's pending list names, each its rule and its path. */
  readonly pending: ReadonlyArray<PendingEntry>
}

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: CohesionRule; readonly path: string }

const SOURCE_EXTENSIONS = ['.ts', '.tsx']

// The folders a walk never enters: installed and built code, which is no project's own
const SKIPPED_FOLDERS = ['node_modules', 'dist']

// The source files under a folder, path relative to it, hidden entries and skipped folders aside
const listSources = (folder: string, prefix = ''): Array<string> =>
  readdirSync(join(folder, prefix), { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .flatMap((entry) => {
      const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`

      if (entry.isDirectory())
        return SKIPPED_FOLDERS.includes(entry.name) ? [] : listSources(folder, path)

      return SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension)) ? [path] : []
    })

const TSCONFIG = 'tsconfig.json'

// The tsconfig.json that holds a home, from the root: the nearest in the home, a folder above it or
// the root; none when no folder holds one
const findTsconfig = (root: string, home: string): string | undefined => {
  const segments = home.split('/')

  return segments
    .map((_, index) => `${segments.slice(0, segments.length - index).join('/')}/${TSCONFIG}`)
    .concat(TSCONFIG)
    .find((path) => existsSync(join(root, path)))
}

// The LCOM96b limit of each layer a class is scored in: the architectural-boundaries note's table,
// whose shared/ row is a context's own (modules/*/shared/), never the home's global shared/
const LIMITS = [
  { layer: 'domain', limit: 0.5, contextsOwn: false },
  { layer: 'infrastructure', limit: 0.7, contextsOwn: false },
  { layer: 'shared', limit: 0.4, contextsOwn: true },
]

// A test double's suffixes: a fake or a stub is a test's, never a layer's class
const TEST_DOUBLE_SUFFIXES = ['Fake', 'Stub']

const TEST_ENDINGS = ['.test.ts', '.test.tsx']

// A file of the workspace, parsed; path from the root
const parseSource = (root: string, path: string): SourceFile =>
  createSourceFile(path, readFileSync(join(root, path), 'utf8'), ScriptTarget.Latest, true)

// The names of the classes a file declares, a test double's aside
const listDeclaredClasses = (root: string, path: string): Array<string> =>
  collectNodes(parseSource(root, path))
    .filter(isClassDeclaration)
    .flatMap((node) => (node.name === undefined ? [] : [node.name.text]))
    .filter((name) => !TEST_DOUBLE_SUFFIXES.some((suffix) => name.endsWith(suffix)))

// The fields of a class that are readonly and initialised with a string literal: its tags, which
// name the class's case and no method needs to read
const getTagNames = (root: string, path: string, className: string): Array<string> => {
  const source = parseSource(root, path)

  return collectNodes(source)
    .filter(isClassDeclaration)
    .filter((node) => node.name?.text === className)
    .flatMap((node) => node.members)
    .filter(isPropertyDeclaration)
    .filter(
      (member) =>
        member.modifiers?.some((modifier) => modifier.kind === SyntaxKind.ReadonlyKeyword) ===
          true &&
        member.initializer !== undefined &&
        isStringLiteral(member.initializer),
    )
    .map((member) => member.name.getText(source))
}

// The limit of a class's file: the first folder of its path, from the context or the home that
// holds it, that is a scored layer; none when no folder is
const getLimit = (contexts: ReadonlyArray<string>, home: string, path: string) => {
  const context = findContext(contexts, path)

  // Beside the contexts, the shared/ of their src/ alone is read
  if (context === undefined && !path.startsWith(`${home}/shared/`)) return undefined
  const folders = path.substring((context ?? home).length + 1).split('/')

  return folders
    .slice(0, -1)
    .flatMap((folder, depth) =>
      LIMITS.filter(
        ({ layer, contextsOwn }) =>
          layer === folder && (!contextsOwn || (context !== undefined && depth === 0)),
      ),
    )[0]
}

// Whether a run's scope and a home share a folder: archunit builds a compiler program of the scope
// to measure its classes, and a scope apart from the home holds none of the home's
const isReached = (scope: ReadonlyArray<string> | undefined, home: string): boolean =>
  scope === undefined ||
  scope.some((folder) => isInScope([folder], home) || isInScope([home], folder))

/**
 * The cohesion check.
 *
 * @param root - The workspace's root folder.
 * @param configuration - The project's contexts and its pending list.
 * @returns One failure per class at or above its layer's limit and per class the rule did not
 *   measure, none when every class of a scored layer is cohesive; and one notice per class rule
 *   that read nothing.
 */
const runCohesion = (
  root: string,
  configuration: CohesionConfiguration,
  scope: ReadonlyArray<string> | undefined,
): CheckResult & { readonly stopped: ReadonlyArray<StoppedRule> } => {
  const { contexts } = configuration
  const contextHomes = getContextHomes(contexts)

  // A check given no context reads nothing: it would pass every run unseen
  if (contexts.length === 0)
    return {
      failures: toFailures([
        createBreach(
          'maintainability/modularity/cohesion/no-context-read',
          '.',
          'the check read no context',
          SEE_EMPTY_MATCHES,
          'remove the override that gives it the package',
        ),
      ]),
      notices: [],
      stopped: [],
    }

  const homes = contextHomes.map((home) => ({ home, sources: listSources(join(root, home)) }))
  // A home that holds no source file reads nothing
  const emptyLines = homes
    .filter(({ sources }) => sources.length === 0)
    .map(({ home }) =>
      createBreach(
        'maintainability/modularity/cohesion/context-home-without-source',
        home,
        'the context home holds no source file: the cohesion rule read nothing',
        SEE_EMPTY_MATCHES,
      ),
    )

  // A home no tsconfig.json holds gives archunit nothing to read
  const unheldLines = homes
    .filter(({ home, sources }) => sources.length > 0 && findTsconfig(root, home) === undefined)
    .map(({ home }) =>
      createBreach(
        'maintainability/modularity/cohesion/context-home-without-tsconfig',
        home,
        'no tsconfig.json holds the context home: the cohesion rule read nothing',
        SEE_CONFIG,
        'write the tsconfig.json of the package that holds it',
      ),
    )

  const classReads = homes.flatMap(({ home, sources }) => {
    const tsconfig = findTsconfig(root, home)

    if (sources.length === 0 || tsconfig === undefined || !isReached(scope, home)) return []

    // A scoped run gives archunit the scope's folders alone: it reads the files its tsconfig.json
    // includes, so one written outside the project includes the folders by their absolute paths;
    // archunit 2.5.4 reads that file's include alone, passing the rest as compiler options
    using folder = mkdtempDisposableSync(join(tmpdir(), 'fitness-cohesion-'))
    const config = scope === undefined ? join(root, tsconfig) : join(folder.path, 'tsconfig.json')

    if (scope !== undefined)
      writeFileSync(config, JSON.stringify({ include: scope.map((path) => join(root, path)) }))

    // The classes archunit measured, each in a file of a scored layer, tests and doubles aside
    const measured = extractClassInfo(config, root)
      .map((info) => ({ info, path: relative(root, resolve(info.filePath)) }))
      // A scoped run measures the classes under its folders alone
      .filter(({ path }) => path.startsWith(`${home}/`) && isInScope(scope, path))
      .filter(({ path }) => !TEST_ENDINGS.some((ending) => path.endsWith(ending)))
      .filter(({ info }) => !TEST_DOUBLE_SUFFIXES.some((suffix) => info.name.endsWith(suffix)))
      .flatMap(({ info, path }) => {
        const entry = getLimit(contexts, home, path)

        return entry === undefined ? [] : [{ info, path, entry }]
      })
    const limitLines = measured.flatMap(({ info, path, entry }) => {
      const tags = getTagNames(root, path, info.name)
      const value = new LCOM96b().calculate({
        ...info,
        fields: info.fields.filter((field) => !tags.includes(field.name)),
      })

      return value >= entry.limit
        ? [
            createBreach(
              'maintainability/modularity/cohesion/class-above-its-limit',
              path,
              `the class ${info.name} has LCOM96b ${value}, at or above the ${entry.layer}/ limit of ${entry.limit}`,
              SEE_TABLE,
              `split ${info.name} into classes whose methods share their fields`,
            ),
          ]
        : []
    })
    // The classes a scored layer's files declare, tests and doubles aside
    const declared = sources
      .filter((source) => {
        const path = `${home}/${source}`

        return getLimit(contexts, home, path) !== undefined && isInScope(scope, path)
      })
      .filter((source) => !TEST_ENDINGS.some((ending) => source.endsWith(ending)))
      .flatMap((source) => {
        const path = `${home}/${source}`

        return listDeclaredClasses(root, path).map((name) => ({ path, name }))
      })
    // A class of a scored layer archunit did not measure would pass every run unseen
    const unmeasuredLines = declared
      .filter(
        ({ path, name }) =>
          !measured.some((candidate) => candidate.path === path && candidate.info.name === name),
      )
      .map(({ path, name }) =>
        createBreach(
          'maintainability/modularity/cohesion/class-not-measured',
          path,
          `the class ${name} is in a scored layer and the cohesion rule did not measure it`,
          SEE_EMPTY_MATCHES,
          `include ${path} in ${tsconfig}`,
        ),
      )

    return [
      {
        lines: [...limitLines, ...unmeasuredLines],
        measured: measured.length,
        declared: declared.length,
      },
    ]
  })
  // A class rule whose targets no home held read nothing: a notice, never a failure (decision
  // notices-for-empty-rules)
  const ruleReads = [
    {
      rule: 'maintainability/modularity/cohesion/class-above-its-limit',
      read: classReads.some(({ measured }) => measured > 0),
      message: 'the rule read nothing: no class of a scored layer was measured',
    },
    {
      rule: 'maintainability/modularity/cohesion/class-not-measured',
      read: classReads.some(({ declared }) => declared > 0),
      message: 'the rule read nothing: no class is declared in a scored layer',
    },
  ] satisfies ReadonlyArray<RuleRead>
  // A home with no tsconfig.json stops both class rules there, which say so in place of having read
  // nothing
  const stopped = unheldLines.flatMap((by) =>
    ruleReads.map(({ rule }): StoppedRule => ({ rule, path: by.path, by })),
  )
  const notices = ruleReads
    .filter(({ rule, read }) => !read && !stopped.some((stop) => stop.rule === rule))
    .map(({ rule, message }): Notice => ({ rule, path: '.', message }))

  return {
    failures: toFailures([
      ...emptyLines,
      ...unheldLines,
      ...classReads.flatMap(({ lines }) => lines),
    ]),
    notices,
    stopped,
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkCohesion = (
  root: string,
  configuration: CohesionConfiguration,
  scope?: ReadonlyArray<string>,
): CheckResult => {
  const { pending } = configuration
  const { failures, notices, stopped } = runCohesion(root, configuration, scope)
  const applied = applyPendingList(
    failures,
    pending,
    (path) =>
      createRuleFailure(COHESION_CHARACTERISTICS_BY_RULE, {
        rule: 'maintainability/modularity/cohesion/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: 'rules/new-convention-ships-with-its-check.md',
      }),
    stopped,
  )

  return { failures: applied.failures, notices: [...applied.notices, ...notices] }
}
