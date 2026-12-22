/**
 * The fixes a run writes in `pnpm-workspace.yaml`, and the list that names them, so a later run
 * takes out its own and never one I wrote.
 */
import { isCollection, isSeq, parseDocument } from 'yaml'
import { z } from 'zod'

const EXCLUSIONS = 'minimumReleaseAgeExclude'

const writtenFixesSchema = z.object({
  /** The keys written in `overrides`, such as `qs@<6.16.1`. */
  overrides: z.array(z.string()),
  /** The entries written in `minimumReleaseAgeExclude`, such as `qs@6.16.1`. */
  minimumReleaseAgeExclude: z.array(z.string()),
})

export type WrittenFixes = z.infer<typeof writtenFixesSchema>

/** The fixes an earlier run listed; none before the first. */
export const parseWrittenFixes = (text: string | undefined): WrittenFixes =>
  text === undefined
    ? { overrides: [], minimumReleaseAgeExclude: [] }
    : writtenFixesSchema.parse(JSON.parse(text))

/** The fixes of both lists that pass a test. */
export const filterFixes = (
  fixes: WrittenFixes,
  isChosen: (entry: string, list: keyof WrittenFixes) => boolean,
): WrittenFixes => ({
  overrides: fixes.overrides.filter((entry) => isChosen(entry, 'overrides')),
  minimumReleaseAgeExclude: fixes.minimumReleaseAgeExclude.filter((entry) =>
    isChosen(entry, 'minimumReleaseAgeExclude'),
  ),
})

/** The package an override or a release age exclusion names, `@scope/name@range` read whole. */
export const getPackageName = (entry: string): string => entry.substring(0, entry.indexOf('@', 1))

/** pnpm-workspace.yaml with some fixes taken out and others added, the rest and its comments kept. */
export const editFixes = (
  text: string,
  removed: WrittenFixes,
  added: { overrides: Record<string, string>; minimumReleaseAgeExclude: ReadonlyArray<string> },
): string => {
  const document = parseDocument(text)

  for (const key of removed.overrides) document.deleteIn(['overrides', key])
  const exclusions = document.get(EXCLUSIONS)

  if (isSeq(exclusions))
    exclusions.items = exclusions.items.filter(
      (entry) => !removed.minimumReleaseAgeExclude.includes(String(entry)),
    )

  for (const [key, version] of Object.entries(added.overrides))
    document.setIn(['overrides', key], version)

  for (const entry of added.minimumReleaseAgeExclude) {
    if (!document.has(EXCLUSIONS)) document.set(EXCLUSIONS, document.createNode([]))
    document.addIn([EXCLUSIONS], entry)
  }

  for (const name of ['overrides', EXCLUSIONS]) {
    const node = document.get(name)

    if (isCollection(node) && node.items.length === 0) document.delete(name)
  }

  return document.toString({ lineWidth: 0 })
}
