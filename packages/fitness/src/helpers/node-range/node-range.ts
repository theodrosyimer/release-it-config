/**
 * Whether a range of Node versions lies within another, as package.json's engines.node writes them:
 * `^20.19.0 || >=22.12.0`, `>=20 <23`, `18.x`. A range is read as the versions it runs from and up
 * to, so two ranges are compared with no library; a prerelease is read as its version.
 */

// Versions from a first one, held, to a last one, left out, each as one number
type Span = { readonly from: number; readonly to: number }

const STEP = 100_000
const COMPARATOR =
  /^(\^|~|>=|<=|>|<|=)?v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:[-+].*)?$/

const toNumber = (major: number, minor: number, patch: number): number =>
  (major * STEP + minor) * STEP + patch

const readPart = (part: string | undefined): number | undefined =>
  part === undefined || /^[xX*]$/.test(part) ? undefined : Number(part)

// The versions one comparator holds; none for a text that is no comparator
const readComparator = (text: string): Span | undefined => {
  const match = COMPARATOR.exec(text)

  if (match === null) return undefined
  const [, operator] = match
  const [major, minor, patch] = [match[2], match[3], match[4]].map(readPart)

  if (major === undefined) return { from: 0, to: Infinity }
  const from = toNumber(major, minor ?? 0, patch ?? 0)
  const nextMajor = toNumber(major + 1, 0, 0)
  const nextMinor = minor === undefined ? nextMajor : toNumber(major, minor + 1, 0)
  // The first version after what is written: 22 holds every 22.x.y
  const next = patch === undefined ? nextMinor : from + 1

  if (operator === '>=') return { from, to: Infinity }

  if (operator === '>') return { from: next, to: Infinity }

  if (operator === '<') return { from: 0, to: from }

  if (operator === '<=') return { from: 0, to: next }

  if (operator === '~') return { from, to: nextMinor }

  if (operator !== '^') return { from, to: next }

  if (major > 0) return { from, to: nextMajor }

  // Below 1.0.0, a caret keeps the first number that is not zero
  return { from, to: minor === 0 ? next : nextMinor }
}

// The spans of a range, one per alternative; none when a part of it cannot be read
const readRange = (range: string): Array<Span> | undefined => {
  const spans = range.split('||').map((alternative) => {
    const comparators = alternative
      .trim()
      // An operator may stand apart from its version: >= 20
      .replaceAll(/([<>=^~])\s+/g, '$1')
      .split(/\s+/)
      .map((text) => readComparator(text === '' ? '*' : text))

    return comparators.reduce<Span | undefined>(
      (held, span) =>
        held && span && { from: Math.max(held.from, span.from), to: Math.min(held.to, span.to) },
      { from: 0, to: Infinity },
    )
  })
  const read = spans.filter((span) => span !== undefined)

  return read.length === spans.length ? read.filter(({ from, to }) => from < to) : undefined
}

/**
 * Whether every version a range allows is one another range allows; undefined when either cannot be
 * read.
 *
 * @param range - The range to hold.
 * @param allowed - The range it must lie within.
 */
export const isRangeWithin = (range: string, allowed: string): boolean | undefined => {
  const spans = readRange(range)
  const limits = readRange(allowed)?.toSorted((one, other) => one.from - other.from)

  if (spans === undefined || limits === undefined) return undefined

  return spans.every(
    ({ from, to }) =>
      // How far the limits cover it, one after the other
      limits.reduce(
        (covered, limit) => (limit.from <= covered ? Math.max(covered, limit.to) : covered),
        from,
      ) >= to,
  )
}
