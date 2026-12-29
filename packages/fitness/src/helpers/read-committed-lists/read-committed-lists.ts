/**
 * The pending lists as the last commit holds them (prd.json fitness/runner/pending-alert), read with
 * one git call whatever their number, so a run pays almost nothing for them.
 */
import { spawnSync } from 'node:child_process'

import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { parseEntries } from '#/helpers/pending-lists/pending-lists'

// How git heads an object it holds: `<id> <type> <size>`; one it does not hold is `<name> missing`
const HELD_OBJECT = /^\S+ \S+ (\d+)$/

const NEW_LINE = 10

// The texts `git cat-file --batch` answers for some names, in their order: none for an absent object
const splitObjects = (output: Buffer, names: ReadonlyArray<string>): Array<string | undefined> => {
  let offset = 0

  return names.map(() => {
    const start = output.indexOf(NEW_LINE, offset) + 1
    const size = HELD_OBJECT.exec(output.toString('utf8', offset, start - 1))?.[1]

    offset = start

    if (size === undefined) return undefined
    const end = start + Number(size)

    // A new line ends each object
    offset = end + 1

    return output.toString('utf8', start, end)
  })
}

/**
 * The lists the last commit holds, by path; undefined when the project has no commit yet.
 *
 * @param root - The project's root.
 * @param lists - The lists to read, each from the root.
 */
export const readCommittedLists = (
  root: string,
  lists: ReadonlyArray<string>,
): ReadonlyMap<string, ReadonlyArray<ListedEntry>> | undefined => {
  // `./` names a file from the folder git runs in, which may not be its work tree's root
  const names = ['HEAD', ...lists.map((list) => `HEAD:./${list}`)]
  const git = spawnSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: `${names.join('\n')}\n`,
    maxBuffer: Number.POSITIVE_INFINITY,
  })

  if (git.status !== 0) return undefined
  const [head, ...texts] = splitObjects(git.stdout, names)

  if (head === undefined) return undefined

  return new Map(
    lists.flatMap((list, index) => {
      const entries = parseEntries(texts[index] ?? '')

      return entries === undefined ? [] : [[list, entries] as const]
    }),
  )
}
