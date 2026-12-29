/**
 * Open-source dependencies (prd.json fitness/compliance/licence/open-source-dependencies): a
 * workspace package published under an open-source licence depends on no private package of the
 * same workspace, so whoever takes the open-source package takes no code its licence does not
 * cover.
 */
import { join } from 'node:path'

import { z } from 'zod'

import { getOpenSourceLicence } from '#/helpers/open-source-licence/open-source-licence'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const OPEN_SOURCE_DEPENDENCIES_RULES = [
  'compliance/licence/open-source-dependencies/private-package-depended-on',
  'compliance/licence/open-source-dependencies/pending-entry-fixed',
  'compliance/licence/open-source-dependencies/no-manifest-read',
] as const

type OpenSourceDependenciesRule = (typeof OPEN_SOURCE_DEPENDENCIES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (open-source-dependencies.decisions.json, checklist-characteristic).
 */
export const OPEN_SOURCE_DEPENDENCIES_CHARACTERISTICS_BY_RULE = {
  'compliance/licence/open-source-dependencies/private-package-depended-on': ['compliance.licence'],
  'compliance/licence/open-source-dependencies/pending-entry-fixed': ['compliance.licence'],
  'compliance/licence/open-source-dependencies/no-manifest-read': ['compliance.licence'],
} as const satisfies Record<OpenSourceDependenciesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const OPEN_SOURCE_DEPENDENCIES_INPUTS = [
  {
    input: "the workspace's package.json files",
    emptyScenarios: ['A workspace with no package.json'],
  },
  {
    input: 'the pending list',
    emptyScenarios: ['Open-source packages that depend on open-source packages only'],
  },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: OpenSourceDependenciesRule; readonly path: string }

// Where each failure sends its reader: the standard's clause on a licence's obligations
const SEE_RULE = 'ISO/IEC 5230:2020, 3.1.5 License obligations'

// The fields whose packages are installed with the package, in the order the check reports them;
// devDependencies are not shipped with it
const SHIPPED_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const

// The part of a package's manifest this check reads
const manifestSchema = z.object({
  name: z.string().optional(),
  license: z.string().optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional(),
  optionalDependencies: z.record(z.string(), z.string()).optional(),
})

// A package of the workspace: its folder and the part of its manifest the check reads
type Package = { readonly path: string; readonly manifest: z.infer<typeof manifestSchema> }

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<OpenSourceDependenciesRule>

// One breach per private package of the workspace an open-source package ships with
const getBreaches = (dependent: Package, packages: ReadonlyArray<Package>): Array<Breach> => {
  const license = getOpenSourceLicence(dependent.manifest.license)

  if (license === undefined) return []

  return SHIPPED_FIELDS.flatMap((field) =>
    Object.keys(dependent.manifest[field] ?? {}).flatMap((name) => {
      const dependency = packages.find(({ manifest }) => manifest.name === name)

      if (
        dependency === undefined ||
        getOpenSourceLicence(dependency.manifest.license) !== undefined
      )
        return []

      return [
        {
          rule: 'compliance/licence/open-source-dependencies/private-package-depended-on',
          path: join(dependent.path, 'package.json'),
          problem: `it is published under ${license} and depends on ${name} (${field}), a private package (${dependency.manifest.license ?? 'no licence'}): whoever takes it takes code its licence does not cover`,
          fix: `move what it uses from ${name} into an open-source package, or give ${name} a licence compatible with ${license}`,
          see: SEE_RULE,
        },
      ]
    }),
  )
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @param judged - The packages it judges, by their folders: every one, unless given.
 */
export const checkOpenSourceDependencies = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  judged?: ReadonlyArray<string>,
): CheckResult => {
  const packages = readPackageManifests(root).map(({ path, manifest }) => ({
    path,
    manifest: manifestSchema.parse(manifest),
  }))

  // A scan that reads no manifest has missed the project rather than proven it clean
  if (packages.length === 0)
    return {
      failures: [
        createRuleFailure(OPEN_SOURCE_DEPENDENCIES_CHARACTERISTICS_BY_RULE, {
          rule: 'compliance/licence/open-source-dependencies/no-manifest-read',
          path: '.',
          problem: 'the check read no package.json: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }

  const breaches = packages
    .filter(({ path }) => judged === undefined || judged.includes(path))
    .flatMap((dependent) => getBreaches(dependent, packages))
  const unlisted = breaches.filter((breach) => !pending.some((entry) => isListed(breach, entry)))
  const fixed = pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'compliance/licence/open-source-dependencies/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(OPEN_SOURCE_DEPENDENCIES_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: packages.some(({ manifest }) => getOpenSourceLicence(manifest.license) !== undefined)
      ? []
      : [
          {
            rule: 'compliance/licence/open-source-dependencies/private-package-depended-on',
            path: '.',
            message: 'the rule read nothing: no package declares an open-source licence',
          },
        ],
  }
}
