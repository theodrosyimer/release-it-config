/**
 * The packages published-manifest applies to (flexibility/installability/published-manifest).
 */
import { z } from 'zod'

import type { PackageManifest } from '#/runner/check/check'

const manifestSchema = z.object({
  private: z.boolean().default(false),
  files: z.array(z.string()).optional(),
  exports: z.unknown().optional(),
  imports: z.unknown().optional(),
})

/**
 * Whether a package it could publish holds entries to compare with the files it ships.
 *
 * @param manifest - A package as the functions' appliesTo read it.
 */
export const publishesEntries = ({ manifest }: PackageManifest): boolean => {
  const parsed = manifestSchema.parse(manifest)

  return (
    !parsed.private &&
    parsed.files !== undefined &&
    (parsed.exports !== undefined || parsed.imports !== undefined)
  )
}
