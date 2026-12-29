/**
 * The pending alert (prd.json fitness/runner/pending-alert): what every run says of the failures the
 * pending lists name and that are still to fix, in notices alone, so it never changes a run's exit. It
 * takes the listed failures, the lists and those of the last commit as values, and reads nothing.
 */
import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { toRecordedText } from '#/helpers/copy-record/copy-record'
import type { PendingList } from '#/helpers/pending-lists/pending-lists'
import type { Failure, Notice } from '#/runner/check/check'
import {
  byPathThenRule,
  getCountText,
  getEntryFile,
  getFunctionName,
  getFunctionsText,
} from '#/runner/listed-failures/listed-failures'

/** The rules of the alert, each notice's stable id. */
export const PENDING_ALERT_RULES = [
  'runner/pending-alert/still-listed',
  'runner/pending-alert/to-fix',
  'runner/pending-alert/list-not-read',
] as const

/** The inputs the alert reads, each with the scenarios where it reads nothing. */
export const PENDING_ALERT_INPUTS = [
  { input: 'the pending lists', emptyScenarios: ['Nothing listed'] },
  { input: 'the lists of the last commit', emptyScenarios: ['A project with no commit yet'] },
] as const

export type PendingAlertInput = {
  /** The listed failures the run found: they still fail. */
  readonly found: ReadonlyArray<Failure>
  /** The entries it read nothing of: outside its folders, or of a function it did not run. */
  readonly unread: ReadonlyArray<ListedEntry>
  /** Whether the run reads some folders alone, so what it found is a part of what is listed. */
  readonly isScoped: boolean
  /** The one function the run ran, whose failures alone are given; none when it ran every one. */
  readonly only: string | undefined
  /** The lists of the functions that apply to a package. */
  readonly lists: ReadonlyArray<PendingList>
  /** The lists whose function applies to no package. */
  readonly notRead: ReadonlyArray<PendingList>
  /** The lists the last commit holds, by path; none when the project has no commit yet. */
  readonly committed: ReadonlyMap<string, ReadonlyArray<ListedEntry>> | undefined
  /** The files the work tree changes against the last commit, each from the root. */
  readonly changed: ReadonlyArray<string>
}

/** How many listed failures a run shows one by one, beside their count. */
const SHOWN_WHOLE = 10

const getNumberText = (count: number): string => (count === 0 ? 'none' : String(count))

// The entries of a list another version of it does not hold
const listMissing = (
  entries: ReadonlyArray<ListedEntry>,
  other: ReadonlyArray<ListedEntry>,
): Array<ListedEntry> => {
  const held = new Set(other.map(toRecordedText))

  return entries.filter((entry) => !held.has(toRecordedText(entry)))
}

// What the lists lost and gained since the last commit
const getHistoryText = (
  listed: ReadonlyArray<ListedEntry>,
  lists: ReadonlyArray<PendingList>,
  committed: NonNullable<PendingAlertInput['committed']>,
): string => {
  const fixed = lists.flatMap(({ list, entries }) =>
    listMissing(committed.get(list) ?? [], entries),
  )
  const added = lists.flatMap(({ list, entries }) =>
    listMissing(entries, committed.get(list) ?? entries),
  )
  const addedText = added.length === 0 ? '' : ` and ${added.length} added`
  // A list the last commit does not hold is a function's set up since: none of its entries was added
  // to a list
  const setUpSince = new Set(
    lists
      .filter(({ list }) => !committed.has(list))
      .flatMap(({ entries }) => entries.map(getFunctionName)),
  )

  if (setUpSince.size === 0)
    return `${getNumberText(fixed.length)} fixed${addedText} since the last commit`
  const ofThem = listed.filter((entry) => setUpSince.has(getFunctionName(entry)))
  const functions = setUpSince.size === 1 ? 'a function' : `${setUpSince.size} functions`

  return `${ofThem.length} of ${functions} set up since the last commit, ${getNumberText(fixed.length)} of the others fixed${addedText}`
}

// How many are still to fix, of which functions, and how to read them all
const getCountNotices = ({
  found,
  unread,
  isScoped,
  only,
  lists,
  committed,
}: PendingAlertInput): Array<Notice> => {
  const listed = [...found, ...unread]

  if (listed.length === 0) return []
  const clauses = [
    `${getCountText(listed)}${only === undefined ? '' : ' of this function'} still to fix`,
    ...(isScoped ? [`${getNumberText(found.length)} of them in what this run read`] : []),
    ...(committed === undefined
      ? []
      : [
          committed.size === 0
            ? 'all of functions set up since the last commit'
            : getHistoryText(listed, lists, committed),
        ]),
  ].join(', ')
  const command = 'read them all with fitness pending list'

  return [
    {
      rule: 'runner/pending-alert/still-listed',
      path: '.',
      message:
        only === undefined
          ? `${clauses}: ${getFunctionsText(listed)}; ${command}`
          : `${clauses}; ${command} --function ${only}`,
    },
  ]
}

const createEntryNotice = ({ rule, path, problem, fix, see }: Failure): Notice => ({
  rule: 'runner/pending-alert/to-fix',
  path,
  message: `${rule}, listed: ${problem}.${fix === undefined ? '' : ` Fix: ${fix}.`} See ${see}`,
})

// The failures shown one by one: those of the changed files first, and the others only when all are few
const getEntryNotices = ({ found, changed }: PendingAlertInput): Array<Notice> => {
  const isOnChanged = (failure: Failure): boolean => changed.includes(getEntryFile(failure))
  const sorted = found.toSorted(byPathThenRule)
  const onChanged = sorted.filter(isOnChanged)

  if (found.length <= SHOWN_WHOLE)
    return [...onChanged, ...sorted.filter((failure) => !isOnChanged(failure))].map(
      createEntryNotice,
    )
  const shown = onChanged.slice(0, SHOWN_WHOLE).map(createEntryNotice)

  if (onChanged.length <= SHOWN_WHOLE) return shown

  return [
    ...shown,
    {
      rule: 'runner/pending-alert/to-fix',
      path: '.',
      message: `${onChanged.length - SHOWN_WHOLE} more on the files you changed: read them with fitness pending list --changed`,
    },
  ]
}

const getNotReadNotices = ({ notRead }: PendingAlertInput): Array<Notice> =>
  notRead.map(({ list, entries }) => ({
    rule: 'runner/pending-alert/list-not-read',
    path: list,
    message: `it lists ${entries.length} ${entries.length === 1 ? 'failure' : 'failures'} and its function applies to no package: empty it`,
  }))

/** The notices of the listed failures, the count of them first. */
export const getPendingAlert = (input: PendingAlertInput): Array<Notice> => [
  ...getCountNotices(input),
  ...getEntryNotices(input),
  ...getNotReadNotices(input),
]
