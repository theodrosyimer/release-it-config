/**
 * How the failures the pending lists name are told, by every run's alert and by `fitness pending list`
 * (prd.json fitness/runner/pending-alert and fitness/runner/pending-list): their count, by function,
 * and their order, so a file's are together.
 */
import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { compareCodeUnits } from '#/helpers/compare-code-units/compare-code-units'

/** The file or the folder of an entry: the part of its path before `#`, which names a place in a file. */
export const getEntryFile = ({ path }: ListedEntry): string => path.split('#')[0] ?? path

/** The function of an entry's rule, `<characteristic>/<subcharacteristic>/<function>/<rule>`. */
export const getFunctionName = ({ rule }: ListedEntry): string =>
  rule.substring(0, rule.lastIndexOf('/'))

/** By path, then rule, in code-unit order. */
export const byPathThenRule = (first: ListedEntry, second: ListedEntry): number =>
  compareCodeUnits(first.path, second.path) || compareCodeUnits(first.rule, second.rule)

/** How many there are: `1 listed failure`. */
export const getCountText = ({ length }: ReadonlyArray<ListedEntry>): string =>
  `${length} ${length === 1 ? 'listed failure' : 'listed failures'}`

/** How many each function has, the one with the most first, by its last name: `slice-layout 129`. */
export const getFunctionsText = (listed: ReadonlyArray<ListedEntry>): string =>
  [...Map.groupBy(listed, getFunctionName)]
    .toSorted(([, first], [, second]) => second.length - first.length)
    .map(([name, { length }]) => `${name.substring(name.lastIndexOf('/') + 1)} ${length}`)
    .join(', ')
