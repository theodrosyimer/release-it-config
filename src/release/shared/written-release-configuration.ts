/**
 * What the setup writes in a project's `.release-it.json`, besides the shared configuration it
 * extends: the hooks a run knows as the setup's own, whatever the target it set the project up for.
 */
import { z } from 'zod'

import { RELEASE_TARGET_NAMES } from '#/release/contracts/release-targets'
import { SHARED_CONFIGURATION, getGuardHook } from '#/release/contracts/shared-configuration'

/** The hook that gives every workspace package the root's new version; `pnpm -r` leaves the root out. */
export const MONOREPO_VERSION_HOOK = 'pnpm -r exec npm pkg set version=${version}'

const WRITTEN_HOOKS: ReadonlyArray<string> = [
  ...RELEASE_TARGET_NAMES.map(getGuardHook),
  MONOREPO_VERSION_HOOK,
]

export const isHookWrittenBySetup = (hook: string): boolean => WRITTEN_HOOKS.includes(hook)

const extendingSchema = z.looseObject({ extends: z.unknown().optional() })

/** The shared configuration a project extends, one for each kind of target. */
const SHARED_PATHS: ReadonlyArray<unknown> = Object.values(SHARED_CONFIGURATION.extendsPaths)

/** Whether a `.release-it.json` is the setup's: it extends the shared configuration, and it alone. */
export const extendsSharedConfiguration = (text: string): boolean =>
  SHARED_PATHS.includes(extendingSchema.parse(JSON.parse(text)).extends)
