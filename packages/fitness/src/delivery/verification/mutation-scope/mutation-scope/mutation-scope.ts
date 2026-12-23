/**
 * Mutation scope (prd.json fitness/delivery/verification/mutation-scope): in a package that runs
 * mutation tests, every file whose role makes it a pure module that owns a decision is in its
 * Stryker mutate list, so a round that forgets its entry fails instead of leaving the file
 * unmutated in silence.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, matchesGlob } from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

import { holdsTypesAlone } from '#/helpers/holds-types-alone/holds-types-alone'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { isStrykerConfiguration } from '#/helpers/stryker-files/stryker-files'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const MUTATION_SCOPE_RULES = [
  'delivery/verification/mutation-scope/eligible-file-not-mutated',
  'delivery/verification/mutation-scope/pending-entry-fixed',
  'delivery/verification/mutation-scope/no-source-read',
] as const

type MutationScopeRule = (typeof MUTATION_SCOPE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (mutation-scope.decisions.json, checklist-characteristic).
 */
export const MUTATION_SCOPE_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/mutation-scope/eligible-file-not-mutated': [
    'delivery.verification',
    'maintainability.testability',
  ],
  'delivery/verification/mutation-scope/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/mutation-scope/no-source-read': ['delivery.verification'],
} as const satisfies Record<MutationScopeRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const MUTATION_SCOPE_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  { input: 'the pending list', emptyScenarios: ['Every eligible file mutated'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: MutationScopeRule; readonly path: string }

// Where each failure sends its reader: the note that says which files mutation testing covers
const SEE_RULE = 'Mutation testing scope eligibility, The criterion'

// The roles that make a slice's file a pure module that owns a decision, each its file's suffix
const SLICE_ROLES = ['decide', 'evolve', 'project', 'react'] as const

// A fold's name: a module with no role suffix, directly in a context's domain/
const FOLD_NAME = /^[^.]+\.ts$/

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<MutationScopeRule>

// A Stryker configuration once imported: its folder as the prefix of the files of the package it
// runs (none at the root), and its mutate list,
// none in a parent that packages spread, or where Stryker's default applies
interface Configuration {
  readonly path: string
  readonly prefix: string
  readonly mutate: ReadonlyArray<string> | undefined
}

// A configuration that lists the files it mutates
interface MutatingConfiguration extends Configuration {
  readonly mutate: ReadonlyArray<string>
}

// The part of an imported configuration this check reads: its default export's mutate list
const configurationModuleSchema = z.object({
  default: z.object({ mutate: z.array(z.string()).optional() }),
})

// A configuration read as Stryker reads it: the default export of the imported module, a parent
// it spreads applied (the Stryker note, "Configuration": a check of a Stryker setting imports the
// config); a JSON module takes its import attribute, a JavaScript one takes none
const importConfiguration = async (root: string, path: string): Promise<Configuration> => {
  const url = pathToFileURL(join(root, path)).href
  const module: unknown = path.endsWith('.json')
    ? await import(url, { with: { type: 'json' } })
    : await import(url)
  const folder = dirname(path)

  return {
    path,
    prefix: folder === '.' ? '' : `${folder}/`,
    mutate: configurationModuleSchema.parse(module).default.mutate,
  }
}

// Whether a configuration lists the files it mutates: a parent lists none, and a package whose
// configuration lists none mutates Stryker's default, every source under src/ and lib/
const isMutating = (configuration: Configuration): configuration is MutatingConfiguration =>
  configuration.mutate !== undefined

// The role that makes a file a pure module that owns a decision; none for another file, nor for a
// file of types alone in domain/, which holds no decision and no mutant
const getRole = (root: string, path: string): string | undefined => {
  const role = SLICE_ROLES.find((slice) => path.endsWith(`.${slice}.ts`))

  if (role !== undefined) return role
  const [name = '', folder] = path.split('/').toReversed()

  return folder === 'domain' &&
    FOLD_NAME.test(name) &&
    !holdsTypesAlone(readFileSync(join(root, path), 'utf8'))
    ? 'a fold in domain/'
    : undefined
}

// Whether a mutate list mutates a file, its path from the package: read in order, an entry that
// starts with ! takes the files it matches out (Stryker 10.1.1, dist/src/fs/project-reader.js,
// resolveFileDescriptions)
const isMutated = (path: string, mutate: ReadonlyArray<string>): boolean =>
  mutate.reduce(
    (mutated, pattern) =>
      pattern.startsWith('!')
        ? mutated && !matchesGlob(path, pattern.substring(1))
        : mutated || matchesGlob(path, pattern),
    false,
  )

// One breach per eligible file of a package its configuration's mutate list leaves out; a package
// with no configuration runs no mutation test, so none of its files is
const getBreaches = (
  root: string,
  path: string,
  configurations: ReadonlyArray<MutatingConfiguration>,
): Array<Breach> => {
  const role = getRole(root, path)

  if (role === undefined) return []

  return configurations
    .filter(({ prefix }) => path.startsWith(prefix))
    .filter(({ prefix, mutate }) => !isMutated(path.substring(prefix.length), mutate))
    .map((configuration) => ({
      rule: 'delivery/verification/mutation-scope/eligible-file-not-mutated',
      path,
      problem: `its role, ${role}, makes it a pure module that owns a decision, and its package's mutate list leaves it out: its mutants are never run`,
      fix: `add it to mutate in ${configuration.path}`,
      see: SEE_RULE,
    }))
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root, inside a git work tree.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @param scope - A scoped run's folders, each from the root: only the eligible files under them are
 * checked.
 */
export const checkMutationScope = async (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  scope?: ReadonlyArray<string>,
): Promise<CheckResult> => {
  const files = listFilesOnDisk(root)

  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createRuleFailure(MUTATION_SCOPE_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/mutation-scope/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const configurations = await Promise.all(
    files.filter(isStrykerConfiguration).map(async (path) => importConfiguration(root, path)),
  )

  const mutating = configurations.filter(isMutating)
  const breaches = files
    .filter((path) => isInScope(scope, path))
    .flatMap((path) => getBreaches(root, path, mutating))
  const unlisted = breaches.filter((breach) => !pending.some((entry) => isListed(breach, entry)))
  const fixed = pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'delivery/verification/mutation-scope/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(MUTATION_SCOPE_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices:
      configurations.length === 0
        ? [
            {
              rule: 'delivery/verification/mutation-scope/eligible-file-not-mutated',
              path: '.',
              message: 'the rule read nothing: no package runs mutation tests',
            },
          ]
        : [],
  }
}
