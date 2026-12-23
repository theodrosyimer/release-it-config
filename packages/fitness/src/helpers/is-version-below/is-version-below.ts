/**
 * Whether an installed version comes before another, prereleases in their order, as Semantic
 * Versioning 2.0.0 gives it (§11): 0.13.0-beta.47 comes before 0.13.0 and after 0.13.0-beta.9.
 */

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/

type Version = {
  readonly numbers: ReadonlyArray<number>
  readonly prerelease: ReadonlyArray<string>
}

const readVersion = (version: string): Version => {
  const match = VERSION.exec(version)

  if (match === null) throw new Error(`${version} is no version`)
  const [, major, minor, patch, prerelease] = match

  return {
    numbers: [major, minor, patch].map(Number),
    prerelease: prerelease === undefined ? [] : prerelease.split('.'),
  }
}

const isNumeric = (identifier: string): boolean => /^\d+$/.test(identifier)

// The order of two identifiers of a prerelease: numbers by their value and before any word
const compareIdentifiers = (left: string, right: string): number => {
  if (isNumeric(left) && isNumeric(right)) return Number(left) - Number(right)

  if (isNumeric(left) !== isNumeric(right)) return isNumeric(left) ? -1 : 1

  if (left === right) return 0

  return left < right ? -1 : 1
}

const comparePrereleases = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): number => {
  // A release comes after its prereleases
  if (left.length === 0 || right.length === 0) return right.length - left.length
  const difference = left
    .slice(0, right.length)
    .map((identifier, index) => compareIdentifiers(identifier, right[index] ?? ''))
    .find((order) => order !== 0)

  return difference ?? left.length - right.length
}

/**
 * Whether a version comes before a limit.
 *
 * @param version - The installed version, exact.
 * @param limit - The version it is compared with, exact.
 */
export const isVersionBelow = (version: string, limit: string): boolean => {
  const [one, other] = [readVersion(version), readVersion(limit)]
  const difference = one.numbers
    .map((number, index) => number - (other.numbers[index] ?? 0))
    .find((order) => order !== 0)

  return (difference ?? comparePrereleases(one.prerelease, other.prerelease)) < 0
}
