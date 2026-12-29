/**
 * The blocks a project's prd.json files hold, and whether a test sits under one: a slice's id then a
 * scenario or a guarantee of that slice, or an invariant's id then its statement
 * (naming-conventions, "Test names").
 */
import { posix } from 'node:path'

import { parseJson } from '#/helpers/parse-json/parse-json'
import { PrdSchema, getChapterSlices } from '#/helpers/prd-file/prd-file'

// A block as one key: its owner's id and its title
const toKey = (id: string, title: string): string => `${id}\n${title}`

// The blocks a prd.json holds, none when it is no prd.json of the prd skill's shape
const listBlocks = (text: string): Array<string> | undefined => {
  const { data } = PrdSchema.safeParse(parseJson(text))

  if (data === undefined) return undefined
  const { chapters = [], invariants = [] } = data

  return [
    ...chapters.flatMap(getChapterSlices).flatMap(({ id, acceptanceCriteria, guarantees = {} }) => [
      ...acceptanceCriteria.map(({ scenario }) => toKey(id, `Scenario: ${scenario}`)),
      ...Object.values(guarantees)
        .flat()
        .map((guarantee) => toKey(id, `Guarantee: ${guarantee}`)),
    ]),
    ...invariants.map(({ id, statement }) => toKey(id, `Invariant: ${statement}`)),
  ]
}

/** The blocks the prd.json files of a project hold. */
export type SpecifiedBlocks = {
  readonly held: ReadonlySet<string>
  /** Whether the project holds no prd.json, readable or not. */
  readonly isAbsent: boolean
  /** The prd.json files that could not be read, whose blocks are not known. */
  readonly unreadable: ReadonlyArray<string>
}

/**
 * The blocks every prd.json among the files holds.
 *
 * @param files - The project's files.
 */
export const readSpecifiedBlocks = (
  files: ReadonlyArray<{ readonly path: string; readonly text: string }>,
): SpecifiedBlocks => {
  const reads = files
    .filter(({ path }) => posix.basename(path) === 'prd.json')
    .map(({ path, text }) => ({ path, blocks: listBlocks(text) }))

  return {
    isAbsent: reads.length === 0,
    held: new Set(reads.flatMap(({ blocks = [] }) => blocks)),
    unreadable: reads.filter(({ blocks }) => blocks === undefined).map(({ path }) => path),
  }
}

// Vitest cuts a long title a table of cases gives, describe.each(…)('$block'), and ends it with …
const isHeld = (held: ReadonlySet<string>, key: string): boolean =>
  held.has(key) ||
  (key.endsWith('…') && [...held].some((block) => block.startsWith(key.replace(/…$/, ''))))

/**
 * Whether a test sits under a block a prd.json holds, directly under its owner's id.
 *
 * @param ancestors - The titles of the blocks the test sits in, from the outermost.
 */
export const isSpecified = (
  { held }: SpecifiedBlocks,
  ancestors: ReadonlyArray<string | undefined>,
): boolean =>
  ancestors.some((title, index) => isHeld(held, toKey(title ?? '', ancestors[index + 1] ?? '')))

// The title of a block that names a scenario, a guarantee or an invariant
const NAMED_BLOCK = /^(?:Scenario|Guarantee|Invariant): /

/**
 * The block a test names, whether a prd.json holds it or not, with the title above it, which should
 * be its owner's id; none when no title is one.
 *
 * @param ancestors - The titles of the blocks the test sits in, from the outermost.
 */
export const findNamedBlock = (
  ancestors: ReadonlyArray<string | undefined>,
): { readonly owner: string | undefined; readonly title: string } | undefined => {
  const index = ancestors.findIndex((title) => title !== undefined && NAMED_BLOCK.test(title))
  const title = ancestors[index]

  return title === undefined ? undefined : { owner: ancestors[index - 1], title }
}
