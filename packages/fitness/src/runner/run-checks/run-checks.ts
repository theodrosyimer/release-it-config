/**
 * THE FOLD that runs the checks (prd.json fitness/runner/run-checks).
 *
 * One place owns the ordering, so no caller reintroduces it by hand: every
 * check a project's composition lists goes through it.
 *
 * Pure — it takes its checks as VALUES and reads no file — so both orderings
 * plus the throw guard and the empty-list guard are driven directly with fakes.
 */
import { z } from 'zod'

import { compareCodeUnits } from '#/helpers/compare-code-units/compare-code-units'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { AtRisk, Check, Failure, MatchedList, Notice, Package } from '#/runner/check/check'
import { checkResultShape, createRuleFailure } from '#/runner/check/check'
import type { Override } from '#/runner/fitness-config/fitness-config'
import { FUNCTION_NAMES } from '#/runner/fitness-config/fitness-config'

/** What a run reports: every check's failures and notices, and whether the run passes. */
export const runResultSchema = z
  .object({
    ...checkResultShape,
    passed: z
      .boolean()
      .meta({ description: 'False when a key check failed, or a check could not be run.' }),
    scope: z
      .strictObject({
        folders: z
          .array(z.string())
          .readonly()
          .exactOptional()
          .meta({ description: 'The folders the run read, each from the root.' }),
        function: z
          .enum(FUNCTION_NAMES)
          .exactOptional()
          .meta({ description: 'The one function the run ran.' }),
      })
      .exactOptional()
      .meta({
        description: 'What a scoped run was given; absent from a full run, the only verdict.',
      }),
  })
  .readonly()
  .meta({ description: "What a run of a project's checks reports." })

export type RunResult = z.infer<typeof runResultSchema>

/** What the run made of a check's pending list. */
export interface ListedByCheck extends MatchedList {
  readonly name: string
}

/** What the fold gives: the run's result, and what the pending lists kept out of it. */
export interface ChecksRun extends RunResult {
  /** One per check that read its list; none when no check read one. */
  readonly matched?: ReadonlyArray<ListedByCheck>
}

/** The rules of the fold, each failure's stable id. */
export const RUN_CHECKS_RULES = [
  'runner/run-checks/check-threw',
  'runner/run-checks/no-check-listed',
  'runner/run-checks/function-not-installed',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (check.decisions.json, a-thrown-check-is-a-verification-failure): a run that cannot run every check, or
 * lists none, no longer verifies the project, ISO/IEC/IEEE 32675:2022, 3.1.
 */
export const RUN_CHECKS_CHARACTERISTICS_BY_RULE = {
  'runner/run-checks/check-threw': ['delivery.verification'],
  'runner/run-checks/no-check-listed': ['delivery.verification'],
  'runner/run-checks/function-not-installed': ['delivery.verification'],
} as const satisfies Record<(typeof RUN_CHECKS_RULES)[number], AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const RUN_CHECKS_INPUTS = [
  { input: 'the list of checks', emptyScenarios: ['No check listed'] },
] as const

// Where to look when the run itself breaks: the contract every check conforms to
const SEE = 'src/runner/check/check.ts, the check contract'

// A check that throws instead of refusing: the gate can no longer be trusted to run every check
// What Node says when a package or a module a function imports is not there
const NOT_INSTALLED = /^Cannot find (?:package|module) /

const createThrownFailure = (name: string, message: string): Failure =>
  createRuleFailure(RUN_CHECKS_CHARACTERISTICS_BY_RULE, {
    rule: 'runner/run-checks/check-threw',
    path: '.',
    problem: `the check ${name} threw instead of refusing: ${message}`,
    fix: NOT_INSTALLED.test(message)
      ? 'run pnpm install: a package the function imports is not installed'
      : 'return the failures as records instead of throwing',
    see: SEE,
  })

// A run that lists no check: a gate that read nothing would pass vacuously
const NO_CHECK_FAILURE = createRuleFailure(RUN_CHECKS_CHARACTERISTICS_BY_RULE, {
  rule: 'runner/run-checks/no-check-listed',
  path: '.',
  problem: 'the run lists no check: an empty read is a broken read',
  fix: "list the project's checks",
  see: SEE,
})

// A package that needs a function the setup left out of this copy, as nothing needed it then
const createNotInstalledFailure = (name: string, path: string): Failure =>
  createRuleFailure(RUN_CHECKS_CHARACTERISTICS_BY_RULE, {
    rule: 'runner/run-checks/function-not-installed',
    path,
    problem: `it now needs the function ${name}, which this project's copy of fitness does not hold`,
    fix: "run node <fitness's checkout>/src/runner/command-line/command-line.cli.ts project setup --root <this project>, then pnpm install: the setup writes the copy, which nobody edits, and lists no failure of the code you are writing",
    see: 'skills/fitness/references/project-setup.md',
  })

// Failures by rule, then path; failures of one rule and one path keep the order they came in
const byRuleThenPath = (first: Failure, second: Failure): number =>
  compareCodeUnits(first.rule, second.rule) || compareCodeUnits(first.path, second.path)

/** Failures in the order a run reports them: by rule, then path. */
export const sortFailures = (failures: ReadonlyArray<Failure>): Array<Failure> =>
  failures.toSorted(byRuleThenPath)

// A record of a scoped run on the project (.) is its scope's: it goes on each folder of the scope
const placeOnScope = <Record extends { readonly path: string }>(
  scope: ReadonlyArray<string> | undefined,
  record: Record,
): Array<Record> =>
  scope === undefined || record.path !== '.'
    ? [record]
    : scope.map((folder) => ({ ...record, path: folder }))

/**
 * What a run knows of the project's packages, read before it starts, so the fold stays pure: each
 * package, and the owner's overrides of what a function applies to.
 */
export type Applicability = {
  readonly packages: ReadonlyArray<Package>
  readonly overrides: ReadonlyArray<Override>
}

/**
 * The packages a check applies to, by its appliesTo and the owner's overrides: an empty list when
 * the project needs it nowhere; undefined when it declares no appliesTo, or no packages are given,
 * and it runs on the project.
 *
 * @param check - The check, its name and its appliesTo.
 * @param applicability - The project's packages and the owner's overrides.
 * @param scope - A scoped run's folders, each from the root; none for the whole project.
 */
export const getPackages = (
  { name, appliesTo }: Pick<Check, 'name' | 'appliesTo'>,
  applicability: Applicability | undefined,
  scope?: ReadonlyArray<string>,
): ReadonlyArray<string> | undefined => {
  if (appliesTo === undefined || applicability === undefined) return undefined

  // The owner's override of a package wins over what the package holds
  const isApplied = (manifest: Package): boolean =>
    applicability.overrides.find(
      (override) => override.function === name && override.package === manifest.path,
    )?.applies ?? appliesTo(manifest, applicability.packages)

  // A scoped run gives it only the packages in its scope, and the package that holds a folder of it
  const isReached = (path: string): boolean =>
    isInScope(scope, path) || (scope ?? []).some((folder) => isInScope([path], folder))

  return applicability.packages
    .filter((manifest) => isApplied(manifest) && isReached(manifest.path))
    .map(({ path }) => path)
}

/**
 * The run of a project's checks.
 *
 * @param checks - The checks, in the order the run lists them.
 * @param root - The project's root, each check's input.
 * @param scope - The folders a scoped run reads, each from the root; none for a full run.
 */
export const runChecks = async (
  checks: ReadonlyArray<Check>,
  root: string,
  scope?: ReadonlyArray<string>,
  applicability?: Applicability,
): Promise<ChecksRun> => {
  if (checks.length === 0) return { failures: [NO_CHECK_FAILURE], notices: [], passed: false }

  const failures: Array<Failure> = []
  const notices: Array<Notice> = []
  const matched: Array<ListedByCheck> = []
  let passed = true

  for (const check of checks) {
    const packages = getPackages(check, applicability, scope)

    // A function that applies to no package is not run, and prints nothing
    if (packages?.length === 0) continue

    // A check the project needs and does not hold is never missing in silence, whatever its tier
    if (check.installed === false) {
      // One every package needs is the project's to install, named once
      const isEverywhere =
        packages === undefined || packages.length === applicability?.packages.length

      failures.push(
        ...(isEverywhere ? ['.'] : packages).map((path) =>
          createNotInstalledFailure(check.name, path),
        ),
      )
      passed = false
      continue
    }

    try {
      const result = await (packages === undefined ? check.run(root) : check.run(root, packages))
      // A scoped run's functions read its folders alone, so every finding they report is kept;
      // a failure on the project (.), such as a read of nothing, is the full run's verdict, and a
      // scoped run reports it as a notice on its folders
      const isProjectFailure = (failure: Failure): boolean =>
        scope !== undefined && failure.path === '.' && !failure.rule.startsWith('runner/')
      // A pending entry outside the scope names a file the function did not read: a scoped run
      // cannot tell it fixed, and the entry still covers a finding on the scope's own home
      const isUnreadEntry = (failure: Failure): boolean =>
        failure.rule.endsWith('/pending-entry-fixed') && !isInScope(scope, failure.path)
      const kept = result.failures.filter(
        (failure) => !isProjectFailure(failure) && !isUnreadEntry(failure),
      )
      failures.push(...kept)

      if (result.list !== undefined) matched.push({ name: check.name, ...result.list })
      notices.push(
        ...[
          ...result.failures
            .filter(isProjectFailure)
            .map(({ rule, path, problem }) => ({ rule, path, message: problem })),
          ...result.notices,
        ].flatMap((notice) => placeOnScope(scope, notice)),
      )

      // Only a key check's failure fails the run; a relevant one is reported and lets it pass
      if (check.tier === 'key' && kept.length > 0) passed = false
    } catch (error) {
      failures.push(
        createThrownFailure(check.name, error instanceof Error ? error.message : String(error)),
      )
      // A check that could not run cannot be trusted to have passed, whatever its tier
      passed = false
    }
  }

  return {
    failures: sortFailures(failures),
    notices,
    passed,
    ...(matched.length > 0 && { matched }),
  }
}
