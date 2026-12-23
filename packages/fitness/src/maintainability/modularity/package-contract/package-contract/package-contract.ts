/**
 * One contract per package (rules/package-contract-and-its-reference.md; prd.json
 * fitness/maintainability/modularity/package-contract): its `exports` names one entry, `.`, the contract
 * `src/index.ts`, and the script that records the contract reads the package's entry and nothing
 * behind it. A package not built that way yet is listed in the project's pending list: its listed
 * failures are skipped, and a listed failure that is fixed is reported, so the list only shrinks.
 * The faults about the record itself are `@thyi/contract`'s. Comes from deploy-platform's
 * packages/gates.
 */
import { posix } from 'node:path'

import { z } from 'zod'

import {
  type PackageFacts,
  RECORD_SCRIPT_PATH,
} from '#/helpers/read-workspace-packages/read-workspace-packages'
import type { AtRisk, CheckResult, Failure, Notice, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PACKAGE_CONTRACT_RULES = [
  'maintainability/modularity/package-contract/no-single-entry',
  'maintainability/modularity/package-contract/no-record-script',
  'maintainability/modularity/package-contract/record-script-reads-internals',
  'maintainability/modularity/package-contract/pending-entry-fixed',
  'maintainability/modularity/package-contract/no-package-read',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (package-contract.decisions.json, checklist-characteristic).
 */
export const PACKAGE_CONTRACT_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/package-contract/no-single-entry': ['maintainability.modularity'],
  'maintainability/modularity/package-contract/no-record-script': ['maintainability.modularity'],
  'maintainability/modularity/package-contract/record-script-reads-internals': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/package-contract/pending-entry-fixed': ['maintainability.modularity'],
  'maintainability/modularity/package-contract/no-package-read': ['maintainability.modularity'],
} as const satisfies Record<PackageContractRule, AtRisk>

type PackageContractRule = (typeof PACKAGE_CONTRACT_RULES)[number]

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PACKAGE_CONTRACT_INPUTS = [
  { input: 'the packages', emptyScenarios: ['A workspace with no package'] },
  { input: 'the pending list', emptyScenarios: ['A package built as the convention says'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: PackageContractRule; readonly path: string }

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_RULE = 'rules/package-contract-and-its-reference.md'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<PackageContractRule>

const createBreach = (
  rule: PackageContractRule,
  path: string,
  problem: string,
  see: string,
  fix?: string,
): Breach => ({ rule, path, problem, ...(fix !== undefined && { fix }), see })

/** The one entry the convention allows: `.`, the contract's source `src/index.ts`. */
const singleEntrySchema = z.strictObject({
  '.': z.object({ '@repo/source': z.literal('./src/index.ts') }),
})

/** A record script may read Node's own modules, and its package's entry by the package's name. */
const isAllowedSpecifier = (specifier: string, name: string): boolean =>
  specifier.startsWith('node:') || specifier === name

const getBreaches = ({
  path,
  name,
  exports,
  recordScriptSpecifiers,
}: PackageFacts): Array<Breach> => {
  // A single package's root, at `.`, gives each path from the project's root
  const recordScript = posix.join(path, RECORD_SCRIPT_PATH)
  const singleEntry = singleEntrySchema.safeParse(exports).success
    ? []
    : [
        createBreach(
          'maintainability/modularity/package-contract/no-single-entry',
          posix.join(path, 'package.json'),
          'its exports do not name one entry, ".", whose "@repo/source" is "./src/index.ts": the contract is the package\'s only exposed element',
          SEE_RULE,
          'make exports name one entry, ".", whose "@repo/source" is "./src/index.ts"',
        ),
      ]

  if (recordScriptSpecifiers === undefined)
    return [
      ...singleEntry,
      createBreach(
        'maintainability/modularity/package-contract/no-record-script',
        recordScript,
        "it is missing: it writes the record from the package's entry",
        SEE_RULE,
        `write it, reading the contract from '${name}', the package's entry`,
      ),
    ]
  const internals = recordScriptSpecifiers.filter(
    (specifier) => !isAllowedSpecifier(specifier, name),
  )

  if (internals.length === 0) return singleEntry

  return [
    ...singleEntry,
    createBreach(
      'maintainability/modularity/package-contract/record-script-reads-internals',
      recordScript,
      `it reads ${internals.join(', ')}: the record holds what is behind the contract`,
      SEE_RULE,
      `import the contract from '${name}', the package's entry`,
    ),
  ]
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/**
 * The package contract check.
 *
 * @param packages - The workspace's packages, as `readWorkspacePackages` reads them.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 * @returns One failure per breach, each its characteristic, rule, path, problem, fix when one is
 *   known, and where to look; none when every package keeps the convention but the listed ones.
 */
const listPackageContractFailures = (
  packages: ReadonlyArray<PackageFacts>,
  pending: ReadonlyArray<PendingEntry>,
): Array<Failure> => {
  const breaches =
    packages.length === 0
      ? [
          createBreach(
            'maintainability/modularity/package-contract/no-package-read',
            '.',
            'the check read no package: an empty read is a broken read',
            SEE_EMPTY,
          ),
        ]
      : packages.flatMap(getBreaches)
  const unlisted = breaches.filter((breach) => !pending.some((entry) => isListed(breach, entry)))
  const fixed = pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }) =>
      createBreach(
        'maintainability/modularity/package-contract/pending-entry-fixed',
        path,
        'it is listed as pending and no longer fails',
        SEE_PENDING,
        'remove it from the pending list',
      ),
    )

  return [...unlisted, ...fixed].map((breach) =>
    createRuleFailure(PACKAGE_CONTRACT_CHARACTERISTICS_BY_RULE, breach),
  )
}

// The notices of the rules that read nothing: only the record script's reading can, when no package
// holds a record script; every other rule reads each package, which the empty-read failure requires
const listNotices = (packages: ReadonlyArray<PackageFacts>): Array<Notice> =>
  packages.length > 0 &&
  packages.every(({ recordScriptSpecifiers }) => recordScriptSpecifiers === undefined)
    ? [
        {
          rule: 'maintainability/modularity/package-contract/record-script-reads-internals',
          path: '.',
          message: 'the rule read nothing: no package holds a record script',
        },
      ]
    : []

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkPackageContract = (
  packages: ReadonlyArray<PackageFacts>,
  pending: ReadonlyArray<PendingEntry>,
): CheckResult => ({
  failures: listPackageContractFailures(packages, pending),
  notices: listNotices(packages),
})
