/**
 * What `fitness pending list` answers (prd.json fitness/runner/pending-list): every failure the pending
 * lists name that still fails, with what it says today, and the entries that have no failure to show.
 */
import { listChangedFiles } from '@thyi/affected-files'
import { getFailureLine } from '@thyi/command-line'

import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listEntries, readPendingLists } from '#/helpers/pending-lists/pending-lists'
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import type { Failure } from '#/runner/check/check'
import type { FitnessAnswer } from '#/runner/command-line/command-line-answer'
import { composeChecks } from '#/runner/compose-checks/compose-checks'
import {
  byPathThenRule,
  getCountText,
  getEntryFile,
  getFunctionName,
  getFunctionsText,
} from '#/runner/listed-failures/listed-failures'
import { runOnProject } from '#/runner/open-project/open-project'
import type { OpenedProject, ProjectCall } from '#/runner/open-project/open-project'
import { getPackages, runChecks } from '#/runner/run-checks/run-checks'

/** What a call of the command gives. */
export interface PendingListInput extends ProjectCall {
  readonly changed: boolean
}

// How many failures each function has, the functions in code-unit order
const countByFunction = (failures: ReadonlyArray<Failure>): Record<string, number> =>
  Object.fromEntries(
    [...Map.groupBy(failures.map(getFunctionName).toSorted(), (name) => name)].map(
      ([name, { length }]) => [name, length],
    ),
  )

const toRecord = ({ rule, path, characteristic, problem, fix, see }: Failure) => ({
  rule,
  path,
  characteristic,
  problem,
  ...(fix !== undefined && { fix }),
  see,
})

const toEntry = ({ rule, path }: ListedEntry): ListedEntry => ({ rule, path })

const listOpened = async (
  { root, folders, changed }: PendingListInput,
  { config, only }: OpenedProject,
): Promise<FitnessAnswer> => {
  const applicability = { packages: readPackages(root), overrides: config.overrides }
  const checks = composeChecks(config).filter(({ name }) => only === undefined || name === only)
  // The functions read the whole project, so each failure is one the full run finds: a scoped run
  // leaves some of them out
  const { failures: reported, matched = [] } = await runChecks(
    checks,
    root,
    undefined,
    applicability,
  )
  // A failure of the runner's own is a list it could not read, or a function it could not run
  const broken = reported.filter(({ rule }) => rule.startsWith('runner/'))

  if (broken.length > 0)
    return {
      _tag: 'Refused',
      fault: {
        code: 'fitness-broken',
        problem: `the pending lists cannot be read whole, the failures that say why: ${broken.length}`,
        fix: 'do the fix of each failure, or what its see says',
        failures: broken,
      },
    }
  const changedFiles = changed ? listChangedFiles(root) : []
  const isAsked = (entry: ListedEntry): boolean =>
    (folders.length === 0 && !changed) ||
    isInScope(folders, entry.path) ||
    changedFiles.includes(getEntryFile(entry))
  const select = <Entry extends ListedEntry>(entries: ReadonlyArray<Entry>): Array<Entry> =>
    entries.filter(isAsked).toSorted(byPathThenRule)

  const failures = select(matched.flatMap(({ listed }) => listed))
  const fixed = select(matched.flatMap((list) => list.fixed))
  const idle = new Set(
    checks
      .filter((check) => getPackages(check, applicability)?.length === 0)
      .map(({ name }) => name),
  )
  const notRead = select([
    ...listEntries(readPendingLists(root)).filter((entry) => idle.has(getFunctionName(entry))),
    ...matched.flatMap(({ stopped }) => stopped),
  ])

  return {
    _tag: 'Done',
    value: {
      total: failures.length,
      byFunction: countByFunction(failures),
      entries: failures.map(toRecord),
      ...(fixed.length > 0 && { fixed: fixed.map(toEntry) }),
      ...(notRead.length > 0 && { notRead: notRead.map(toEntry) }),
    },
    text: [
      `${getCountText(failures)} still to fix${failures.length === 0 ? '' : `: ${getFunctionsText(failures)}`}`,
      ...failures.map(getFailureLine),
    ],
  }
}

/**
 * The listed failures of a project.
 *
 * @param input - What the call gave.
 */
export const listPending = async (input: PendingListInput): Promise<FitnessAnswer> =>
  runOnProject(input, async (project) => listOpened(input, project))
