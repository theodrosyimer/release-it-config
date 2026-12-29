/**
 * Every pending list of a project, as it is on disk, whatever function each belongs to: the setup's
 * record, the growth check and the pending alert read them all (prd.json fitness/runner/pending-growth
 * and fitness/runner/pending-alert), where a function's run reads its own.
 */
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { parseJson } from '#/helpers/parse-json/parse-json'

/** A pending list: its path from the project's root, and what it names. */
export type PendingList = { readonly list: string; readonly entries: ReadonlyArray<ListedEntry> }

const listSchema = z.array(z.object({ rule: z.string(), path: z.string() }))

/** Every entry of some lists, with the list that names it. */
export const listEntries = (
  lists: ReadonlyArray<PendingList>,
): Array<ListedEntry & { readonly list: string }> =>
  lists.flatMap(({ list, entries }) => entries.map((entry) => ({ list, ...entry })))

/** The entries a list's text holds; undefined when it is no list. */
export const parseEntries = (text: string): ReadonlyArray<ListedEntry> | undefined =>
  listSchema.safeParse(parseJson(text)).data

/**
 * A project's pending lists, but those that cannot be read, which the check reports.
 *
 * @param root - The project's root.
 */
export const readPendingLists = (root: string): Array<PendingList> =>
  globSync('.fitness/pending/**/*.json', { cwd: root })
    .toSorted()
    .flatMap((list) => {
      const entries = parseEntries(readFileSync(join(root, list), 'utf8'))

      return entries === undefined ? [] : [{ list, entries }]
    })
