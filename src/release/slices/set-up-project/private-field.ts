/**
 * package.json's `private`, in line with where a single package is published: a registry takes no
 * private package, and one that is not private can be published by hand, whatever its release does.
 */
import type { ProjectPackageJson } from '#/release/domain/package-json'

/** What the setup did with `private`, or what it leaves to the owner. */
export type PrivateOutcome = { _tag: 'Removed' } | { _tag: 'Set' } | { _tag: 'StillPublic' }

export type PrivatePlan = {
  isPrivate: boolean
  /** Whether the target publishes to a registry. */
  publishes: boolean
  /** Whether the project's release published to a registry before this run. */
  published: boolean
  /** Whether the run holds `--private`. */
  makesPrivate: boolean
}

export const planPrivate = ({
  isPrivate,
  publishes,
  published,
  makesPrivate,
}: PrivatePlan): PrivateOutcome | undefined => {
  if (publishes) return isPrivate ? { _tag: 'Removed' } : undefined

  if (isPrivate) return undefined

  if (makesPrivate) return { _tag: 'Set' }

  return published ? { _tag: 'StillPublic' } : undefined
}

/** package.json with `private` as the outcome says, its other fields as they were. */
export const applyPrivate = (
  packageJson: ProjectPackageJson,
  outcome: PrivateOutcome | undefined,
): ProjectPackageJson => {
  // JSON leaves an undefined field out
  if (outcome?._tag === 'Removed')
    return { ...packageJson, raw: { ...packageJson.raw, private: undefined } }

  if (outcome?._tag === 'Set') return { ...packageJson, raw: { ...packageJson.raw, private: true } }

  return packageJson
}
