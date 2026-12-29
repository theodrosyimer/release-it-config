/**
 * Root dependencies (prd.json fitness/performance-efficiency/time-behaviour/root-dependencies): a
 * monorepo's root package.json depends on no workspace package but fitness's copy (@repo/fitness)
 * and the packages its own configuration files extend or import, so a change in a code package
 * never invalidates every package's turbo cache nor makes --affected select them all.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import * as ts from 'typescript'
import { z } from 'zod'

import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ROOT_DEPENDENCIES_RULES = [
  'performance-efficiency/time-behaviour/root-dependencies/workspace-package-depended-on',
  'performance-efficiency/time-behaviour/root-dependencies/pending-entry-fixed',
  'performance-efficiency/time-behaviour/root-dependencies/no-manifest-read',
] as const

type RootDependenciesRule = (typeof ROOT_DEPENDENCIES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (root-dependencies.decisions.json, checklist-characteristic).
 */
export const ROOT_DEPENDENCIES_CHARACTERISTICS_BY_RULE = {
  'performance-efficiency/time-behaviour/root-dependencies/workspace-package-depended-on': [
    'performance-efficiency.time-behaviour',
    'delivery.verification',
  ],
  'performance-efficiency/time-behaviour/root-dependencies/pending-entry-fixed': [
    'performance-efficiency.time-behaviour',
  ],
  'performance-efficiency/time-behaviour/root-dependencies/no-manifest-read': [
    'performance-efficiency.time-behaviour',
  ],
} as const satisfies Record<RootDependenciesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ROOT_DEPENDENCIES_INPUTS = [
  { input: 'the root package.json', emptyScenarios: ['A project with no root package.json'] },
  { input: 'the pending list', emptyScenarios: ['A root that depends on no workspace package'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: RootDependenciesRule; readonly path: string }

// Where each failure sends its reader: turbo's reason, and the measurement this rule rests on
const SEE_RULE =
  'packages/fitness/src/performance-efficiency/time-behaviour/root-dependencies/root-dependencies/root-dependencies.decisions.json, rule-source'

// fitness's own copy: the root depends on it so its bin runs, and it changes only at a setup
const FITNESS_COPY = '@repo/fitness'

// The fields of the root's manifest this check reads, in the order it reports them
const FIELDS = ['dependencies', 'devDependencies'] as const

// The part of the root's manifest this check reads
const manifestSchema = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
})

// The root's own configuration files: its tsconfigs, and its tools' configuration modules
const TSCONFIG_NAME = /^tsconfig(?:\.[^.]+)?\.json$/
const CONFIGURATION_MODULE_NAME = /\.config\.(?:ts|mts|js|mjs|cjs)$/

// The part of a tsconfig this check reads: the configuration it extends
const tsconfigSchema = z.object({ extends: z.string().optional() })

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<RootDependenciesRule>

// A package's name in a module specifier: @scope/name or name, before any subpath
const getPackageName = (specifier: string): string =>
  specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/')

// The specifiers a tsconfig of the root extends: a tsconfig may hold comments, which its own
// parser reads
const getExtended = (root: string, name: string): Array<string> => {
  const config: unknown = ts.parseConfigFileTextToJson(
    name,
    readFileSync(join(root, name), 'utf8'),
  ).config
  const extended = tsconfigSchema.parse(config).extends

  return extended === undefined ? [] : [extended]
}

// The specifiers a configuration module of the root imports
const getImported = (root: string, name: string): Array<string> =>
  ts
    .createSourceFile(name, readFileSync(join(root, name), 'utf8'), ts.ScriptTarget.Latest)
    .statements.filter(ts.isImportDeclaration)
    .map(({ moduleSpecifier }) => moduleSpecifier)
    .filter(ts.isStringLiteral)
    .map(({ text }) => text)

// The packages the root's own configuration files extend or import: the root needs them, and
// every package of the workspace usually depends on them too
const getConfigurationPackages = (root: string): ReadonlySet<string> => {
  const names = readdirSync(root)

  return new Set(
    [
      ...names
        .filter((name) => TSCONFIG_NAME.test(name))
        .flatMap((name) => getExtended(root, name)),
      ...names
        .filter((name) => CONFIGURATION_MODULE_NAME.test(name))
        .flatMap((name) => getImported(root, name)),
    ].map(getPackageName),
  )
}

// One breach per workspace package a field of the root's manifest depends on, but fitness's copy
// and the packages the root's own configuration reads
const getBreaches = (
  manifest: z.infer<typeof manifestSchema>,
  configurationPackages: ReadonlySet<string>,
): Array<Breach> =>
  FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {})
      .filter(
        ([name, version]) =>
          version.startsWith('workspace:') &&
          name !== FITNESS_COPY &&
          !configurationPackages.has(name),
      )
      .map(([name]) => ({
        rule: 'performance-efficiency/time-behaviour/root-dependencies/workspace-package-depended-on',
        path: 'package.json',
        problem: `it depends on the workspace package ${name} (${field}): turbo counts every change of that package as a change of the root, which invalidates every package's cache and makes --affected select them all`,
        fix: `depend on ${name} from the packages that use it, and run its commands through one of them (pnpm --filter)`,
        see: SEE_RULE,
      })),
  )

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 */
export const checkRootDependencies = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
): CheckResult => {
  const path = join(root, 'package.json')

  // A scan that reads no manifest has missed the project rather than proven it clean
  if (!existsSync(path))
    return {
      failures: [
        createRuleFailure(ROOT_DEPENDENCIES_CHARACTERISTICS_BY_RULE, {
          rule: 'performance-efficiency/time-behaviour/root-dependencies/no-manifest-read',
          path: '.',
          problem: 'the check read no package.json at the root: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(path, 'utf8')))

  const breaches = getBreaches(manifest, getConfigurationPackages(root))
  const unlisted = breaches.filter((breach) => !pending.some((entry) => isListed(breach, entry)))
  const fixed = pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'performance-efficiency/time-behaviour/root-dependencies/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(ROOT_DEPENDENCIES_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: FIELDS.some((field) => manifest[field] !== undefined)
      ? []
      : [
          {
            rule: 'performance-efficiency/time-behaviour/root-dependencies/workspace-package-depended-on',
            path: '.',
            message: 'the rule read nothing: the root declares no dependency',
          },
        ],
  }
}
