/**
 * What the pending alert is given (prd.json fitness/runner/pending-alert): the listed failures a run
 * found, the entries it read nothing of, the last commit's lists and the changed files. A project that
 * lists nothing costs no git call.
 */
import { listChangedFiles } from '@thyi/affected-files'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { PendingList } from '#/helpers/pending-lists/pending-lists'
import { readCommittedLists } from '#/helpers/read-committed-lists/read-committed-lists'
import type { Notice } from '#/runner/check/check'
import { getPendingListPath } from '#/runner/fitness-config/fitness-config'
import type { FunctionName } from '#/runner/fitness-config/fitness-config'
import { getPendingAlert } from '#/runner/pending-alert/pending-alert'
import type { ListedByCheck } from '#/runner/run-checks/run-checks'

/** A run, as the alert reads it. */
export type AlertedRun = {
  readonly root: string
  /** Every pending list of the project. */
  readonly lists: ReadonlyArray<PendingList>
  /** The functions the run was asked for. */
  readonly functions: ReadonlyArray<{ readonly name: FunctionName; readonly applies: boolean }>
  /** The listed failures it found, by the function that found them. */
  readonly matched: ReadonlyArray<ListedByCheck>
  /** The folders a scoped run read; none for a full run. */
  readonly scope: ReadonlyArray<string> | undefined
  /** The one function --function names. */
  readonly only: string | undefined
  /** The changed files, when the run read them already. */
  readonly changed: ReadonlyArray<string> | undefined
}

/** The notices of the failures a run's project lists. */
export const readPendingAlert = ({
  root,
  lists,
  functions,
  matched,
  scope,
  only,
  changed,
}: AlertedRun): Array<Notice> => {
  // The lists of the functions that apply to a package, or of those that apply to none
  const selectLists = (applies: boolean): Array<PendingList & { readonly name: FunctionName }> =>
    functions
      .filter((candidate) => candidate.applies === applies)
      .flatMap(({ name }) =>
        lists
          .filter(({ list }) => list === getPendingListPath(name))
          .map((pending) => ({ ...pending, name })),
      )
  const read = selectLists(true)
  const notRead = selectLists(false).filter(({ entries }) => entries.length > 0)

  if ([...read, ...notRead].every(({ entries }) => entries.length === 0)) return []
  const committed = readCommittedLists(
    root,
    read.map(({ list }) => list),
  )

  return getPendingAlert({
    found: matched.flatMap(({ listed }) => listed),
    // An entry of a function that did not run, or outside the folders of one that did
    unread: read.flatMap(({ name, entries }) => {
      const found = matched.find((candidate) => candidate.name === name)?.listed

      return found === undefined
        ? entries
        : entries.filter(
            ({ rule, path }) =>
              !isInScope(scope, path) &&
              !found.some((failure) => failure.rule === rule && failure.path === path),
          )
    }),
    isScoped: scope !== undefined,
    only,
    lists: read,
    notRead,
    committed,
    // With no commit, nothing is changed against it
    changed: committed === undefined ? [] : (changed ?? listChangedFiles(root)),
  })
}
