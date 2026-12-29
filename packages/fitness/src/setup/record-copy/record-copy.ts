/**
 * Writes what the setup records of a project's copy (prd.json fitness/setup/copy and
 * fitness/setup/pending-lists), once its pending lists are written: the entries it listed, and never one
 * added by hand, so the check refuses it.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { COPY_MARKER } from '#/helpers/copy-marker/copy-marker'
import type { CopyRecord } from '#/helpers/copy-record/copy-record'
import { COPY_FOLDER, splitByRecord, toRecordedText } from '#/helpers/copy-record/copy-record'
import { listEntries, readPendingLists } from '#/helpers/pending-lists/pending-lists'

/**
 * Records the copy's versions and the entries of the project's pending lists the setup answers for.
 *
 * @param root - The project's root.
 * @param versions - Fitness's version, and the prd skill's when one is known.
 * @param earlier - The entries recorded before this run; none when nothing was, so nothing says who
 *   added an entry, and the project starts from what it lists.
 * @param listed - The entries this run listed.
 */
export const recordCopy = (
  root: string,
  versions: Omit<CopyRecord, 'listed'>,
  earlier: ReadonlyArray<string> | undefined,
  listed: ReadonlyArray<{ readonly rule: string; readonly path: string }>,
): void => {
  const own = new Set(listed.map(toRecordedText))
  const entries = listEntries(readPendingLists(root))
  const recorded =
    earlier === undefined
      ? entries
      : [
          ...splitByRecord(
            earlier,
            entries.filter((entry) => !own.has(toRecordedText(entry))),
            (path) => existsSync(join(root, path)),
          ).accounted,
          ...listed,
        ]

  writeFileSync(
    join(root, COPY_FOLDER, COPY_MARKER),
    `${JSON.stringify({ ...versions, listed: [...new Set(recorded.map(toRecordedText))].toSorted() }, null, 2)}\n`,
  )
}
