/**
 * What the setup records in the marker of a project's copy (prd.json fitness/setup/copy): fitness's
 * version, the prd skill's, and the failures the pending lists named when it ran, so a later run can
 * tell the entries it listed from one added by hand.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { COPY_MARKER } from '#/helpers/copy-marker/copy-marker'
import { parseJson } from '#/helpers/parse-json/parse-json'

/** The copy's folder, from the project's root. */
export const COPY_FOLDER = 'packages/fitness'

const copyRecordSchema = z.object({
  version: z.string(),
  prdSkill: z.string().exactOptional(),
  listed: z.array(z.string()).exactOptional(),
})

export type CopyRecord = z.infer<typeof copyRecordSchema>

/** A listed failure as the record holds it: `<rule> <path>`. */
export const toRecordedText = ({
  rule,
  path,
}: {
  readonly rule: string
  readonly path: string
}): string => `${rule} ${path}`

/**
 * The record of a project's copy; none when the project holds no copy, or one no setup marked.
 *
 * @param root - The project's root.
 */
export const readCopyRecord = (root: string): CopyRecord | undefined => {
  const marker = join(root, COPY_FOLDER, COPY_MARKER)

  return existsSync(marker)
    ? copyRecordSchema.safeParse(parseJson(readFileSync(marker, 'utf8'))).data
    : undefined
}

/** A listed failure, its rule and its path. */
export type ListedFailure = { readonly rule: string; readonly path: string }

/**
 * Tells the entries of the pending lists the record accounts for from those it does not. An entry the
 * record does not hold may take the place of one of its rule whose file or folder the project no longer
 * holds, as a rename leaves them; with more such entries of a rule than places, nothing says which.
 *
 * @param recorded - The record, one `<rule> <path>` per entry.
 * @param entries - Every entry of the project's pending lists.
 * @param exists - Whether the project holds a file or a folder, from its root.
 */
export const splitByRecord = <Entry extends ListedFailure>(
  recorded: ReadonlyArray<string>,
  entries: ReadonlyArray<Entry>,
  exists: (path: string) => boolean,
): { readonly accounted: ReadonlyArray<Entry>; readonly added: ReadonlyArray<Entry> } => {
  const held = new Set(recorded)
  const listed = new Set(entries.map(toRecordedText))
  // The rules of the recorded entries whose place is free: no list names them, and their file, the
  // part of the path before #, is gone
  const freed = recorded
    .filter((text) => !listed.has(text))
    .map((text) => {
      const separator = text.indexOf(' ')

      return { rule: text.substring(0, separator), path: text.substring(separator + 1) }
    })
    .filter(({ path }) => !exists(path.split('#')[0] ?? path))
    .map(({ rule }) => rule)
  const count = (rules: ReadonlyArray<string>, rule: string): number =>
    rules.filter((candidate) => candidate === rule).length
  const unheld = entries.filter((entry) => !held.has(toRecordedText(entry)))
  const unheldRules = unheld.map(({ rule }) => rule)
  const isRenamed = ({ rule }: ListedFailure): boolean =>
    count(unheldRules, rule) <= count(freed, rule)

  return {
    accounted: entries.filter((entry) => held.has(toRecordedText(entry)) || isRenamed(entry)),
    added: unheld.filter((entry) => !isRenamed(entry)),
  }
}
