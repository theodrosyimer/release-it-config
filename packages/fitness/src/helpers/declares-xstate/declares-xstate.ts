/**
 * Whether a package declares xstate, the packages the XState functions apply to
 * (security/integrity/negative-space-test, security/integrity/replay-oracle-test).
 */
import { z } from 'zod'

import type { PackageManifest } from '#/runner/check/check'

// The part of a package's manifest that says whether it declares xstate: its dependencies, what
// its code needs to build a machine when it runs
const manifestSchema = z.object({ dependencies: z.record(z.string(), z.string()).optional() })

/**
 * Whether a package declares xstate among its dependencies.
 *
 * @param manifest - A package as the functions' appliesTo read it.
 */
export const declaresXState = ({ manifest }: PackageManifest): boolean =>
  manifestSchema.parse(manifest).dependencies?.['xstate'] !== undefined
