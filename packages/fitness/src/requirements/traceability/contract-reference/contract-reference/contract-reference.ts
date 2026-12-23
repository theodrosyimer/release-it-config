/**
 * The contract reference check (prd.json fitness/requirements/traceability/contract-reference;
 * rules/package-contract-and-its-reference.md): every package that records its contract has, where
 * the generator's configuration puts it, the page its record generates, byte for byte. It fails on
 * a page edited by hand and on one a change of the record left behind.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { readRecordedContracts } from '#/helpers/read-recorded-contracts/read-recorded-contracts'
import { generateContractReference } from '#/requirements/traceability/contract-reference/generate-contract-reference/generate-contract-reference'
import { CONTRACT_REFERENCE_CONFIG } from '#/requirements/traceability/contract-reference/generate-contract-reference/generate-contract-reference.config'
import type { AtRisk, CheckResult, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const CONTRACT_REFERENCE_RULES = [
  'requirements/traceability/contract-reference/page-not-generated',
  'requirements/traceability/contract-reference/no-record-read',
  'requirements/traceability/contract-reference/pending-entry-fixed',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (contract-reference.decisions.json, checklist-characteristic).
 */
export const CONTRACT_REFERENCE_CHARACTERISTICS_BY_RULE = {
  'requirements/traceability/contract-reference/page-not-generated': [
    'requirements.traceability',
    'agent.discoverability',
  ],
  'requirements/traceability/contract-reference/no-record-read': ['requirements.traceability'],
  'requirements/traceability/contract-reference/pending-entry-fixed': ['requirements.traceability'],
} as const satisfies Record<ContractReferenceRule, AtRisk>

type ContractReferenceRule = (typeof CONTRACT_REFERENCE_RULES)[number]

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const CONTRACT_REFERENCE_INPUTS = [
  {
    input: 'the recorded contracts',
    emptyScenarios: ['A workspace whose packages record no contract'],
  },
  { input: 'the pending list', emptyScenarios: ['A page its record generates'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: ContractReferenceRule; readonly path: string }

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_RULE = 'rules/package-contract-and-its-reference.md'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

// A file of the project, its text; none when it is not there
const readText = (path: string): string | undefined =>
  existsSync(path) ? readFileSync(path, 'utf8') : undefined

// The page of each package whose record does not generate it; the empty read when none records
const listBreaches = (root: string, scope: ReadonlyArray<string> | undefined): Array<Failure> => {
  // A scoped run reads the records of the packages under its folders alone
  const records = readRecordedContracts(root).filter(({ path }) => isInScope(scope, path))

  if (records.length === 0)
    return [
      createRuleFailure(CONTRACT_REFERENCE_CHARACTERISTICS_BY_RULE, {
        rule: 'requirements/traceability/contract-reference/no-record-read',
        path: '.',
        problem: 'the check read no recorded contract: an empty read is a broken read',
        see: SEE_EMPTY,
      }),
    ]

  return records.flatMap(({ path, name, record }) => {
    // A single package's root, at `.`, gives the page its path from the project's root
    const page = posix.join(path, CONTRACT_REFERENCE_CONFIG.pagePath)
    const generated = generateContractReference({
      packageName: name,
      record,
      config: CONTRACT_REFERENCE_CONFIG,
    })

    return readText(join(root, page)) === generated
      ? []
      : [
          createRuleFailure(CONTRACT_REFERENCE_CHARACTERISTICS_BY_RULE, {
            rule: 'requirements/traceability/contract-reference/page-not-generated',
            path: page,
            problem: "it is not what the package's recorded contract generates",
            fix: 'run fitness reference generate, which writes it again',
            see: SEE_RULE,
          }),
        ]
  })
}

/**
 * The contract reference check.
 *
 * @param root - The workspace's root, holding pnpm-workspace.yaml.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 */
export const checkContractReference = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  scope?: ReadonlyArray<string>,
): CheckResult => {
  const breaches = listBreaches(root, scope)
  // A pending entry matches a failure by its rule and its path, never by the problem's text
  const isListed = (breach: Failure, entry: PendingEntry): boolean =>
    entry.rule === breach.rule && entry.path === breach.path
  const fixed = pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Failure =>
      createRuleFailure(CONTRACT_REFERENCE_CHARACTERISTICS_BY_RULE, {
        rule: 'requirements/traceability/contract-reference/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: 'rules/new-convention-ships-with-its-check.md',
      }),
    )

  return {
    failures: [
      ...breaches.filter((breach) => !pending.some((entry) => isListed(breach, entry))),
      ...fixed,
    ],
    notices: [],
  }
}
