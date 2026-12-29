/**
 * Published manifest (prd.json fitness/flexibility/installability/published-manifest): every file
 * a published package's `exports` and `imports` name is one the package ships, so it loads in every
 * project that installs it, whatever condition the project selects.
 */
import { join, matchesGlob } from 'node:path'

import { z } from 'zod'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { publishesEntries } from '#/helpers/published-entries/published-entries'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import type { AtRisk, CheckResult, PackageManifest, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PUBLISHED_MANIFEST_RULES = [
  'flexibility/installability/published-manifest/unshipped-file-named',
  'flexibility/installability/published-manifest/pending-entry-fixed',
  'flexibility/installability/published-manifest/no-manifest-read',
] as const

type PublishedManifestRule = (typeof PUBLISHED_MANIFEST_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (published-manifest.decisions.json, checklist-characteristic).
 */
export const PUBLISHED_MANIFEST_CHARACTERISTICS_BY_RULE = {
  'flexibility/installability/published-manifest/unshipped-file-named': [
    'flexibility.installability',
  ],
  'flexibility/installability/published-manifest/pending-entry-fixed': [
    'flexibility.installability',
  ],
  'flexibility/installability/published-manifest/no-manifest-read': ['flexibility.installability'],
} as const satisfies Record<PublishedManifestRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PUBLISHED_MANIFEST_INPUTS = [
  { input: "the project's package.json files", emptyScenarios: ['A project with no package.json'] },
  { input: 'the pending list', emptyScenarios: ['Published entries the package ships'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: PublishedManifestRule; readonly path: string }

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<PublishedManifestRule>

// The fields that name a package's files to whoever resolves an import of it, or inside it
const RESOLVED_FIELDS = ['exports', 'imports'] as const

// The part of a package.json this check reads
const manifestSchema = z.object({
  files: z.array(z.string()).default([]),
  exports: z.unknown().optional(),
  imports: z.unknown().optional(),
  publishConfig: z.record(z.string(), z.unknown()).default({}),
})

// Every file an exports or an imports names, whatever its conditions; a null target names none
const listTargets = (value: unknown): Array<string> =>
  typeof value === 'string' ? [value] : Object.values(value ?? {}).flatMap(listTargets)

// What npm ships whatever files says, and an exports may name
const ALWAYS_SHIPPED = ['package.json'] as const

// Whether files names the target, a folder holding it, written with a last slash or without, or a
// glob matching it
const isShipped = (target: string, files: ReadonlyArray<string>): boolean =>
  [...ALWAYS_SHIPPED, ...files]
    .map((entry) => `./${entry.replace(/\/$/, '')}`)
    .some(
      (shipped) =>
        target === shipped || target.startsWith(`${shipped}/`) || matchesGlob(target, shipped),
    )

// One breach per field naming files the package does not ship
const getBreaches = ({ path, manifest }: PackageManifest): Array<Breach> => {
  const parsed = manifestSchema.parse(manifest)

  return RESOLVED_FIELDS.flatMap((field) => {
    // pnpm writes publishConfig's field in place of the package's own when it packs it
    const published = parsed.publishConfig[field] ?? parsed[field]
    const unshipped = listTargets(published).filter((target) => !isShipped(target, parsed.files))

    if (unshipped.length === 0) return []

    return [
      {
        rule: 'flexibility/installability/published-manifest/unshipped-file-named',
        path: join(path, 'package.json'),
        problem: `its published ${field} name ${unshipped.join(', ')}, which its files do not ship`,
        fix: `write publishConfig.${field} naming only files it ships`,
        see: 'pnpm documentation, package.json, publishConfig',
      },
    ]
  })
}

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @param packages - The packages the run gives it, the owner's overrides applied; without it, those
 *   it applies to.
 */
export const checkPublishedManifest = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  packages?: ReadonlyArray<string>,
): CheckResult => {
  const manifests = readPackageManifests(root)

  // A scan that reads no manifest has missed the project rather than proven it clean
  if (manifests.length === 0)
    return {
      failures: [
        createRuleFailure(PUBLISHED_MANIFEST_CHARACTERISTICS_BY_RULE, {
          rule: 'flexibility/installability/published-manifest/no-manifest-read',
          path: '.',
          problem: 'the check read no package.json: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }

  const published = manifests.filter(
    (manifest) => packages?.includes(manifest.path) ?? publishesEntries(manifest),
  )
  const failures = published
    .flatMap(getBreaches)
    .map((breach) => createRuleFailure(PUBLISHED_MANIFEST_CHARACTERISTICS_BY_RULE, breach))

  return {
    failures: applyPendingList(failures, pending, (path) =>
      createRuleFailure(PUBLISHED_MANIFEST_CHARACTERISTICS_BY_RULE, {
        rule: 'flexibility/installability/published-manifest/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: 'rules/new-convention-ships-with-its-check.md',
      }),
    ).failures,
    // A rule that read nothing leaves a notice, never a failure
    notices:
      published.length > 0
        ? []
        : [
            {
              rule: 'flexibility/installability/published-manifest/unshipped-file-named',
              path: '.',
              message:
                'the rule read nothing: no package it could publish holds files with exports or imports',
            },
          ],
  }
}
