/**
 * The open-source licence a package declares, the packages open-source-dependencies applies to
 * (compliance/licence/open-source-dependencies).
 */
import { z } from 'zod'

import type { PackageManifest } from '#/runner/check/check'

// The licence a package declares when it keeps every right: no one may take its code
const PRIVATE_LICENCE = 'UNLICENSED'

const manifestSchema = z.object({ license: z.string().optional() })

/**
 * Any licence but UNLICENSED; none for a package that declares none, which keeps every right as
 * UNLICENSED does.
 *
 * @param license - A package.json's license, when it holds one.
 */
export const getOpenSourceLicence = (license: string | undefined): string | undefined =>
  license === PRIVATE_LICENCE ? undefined : license

/**
 * Whether a package declares an open-source licence.
 *
 * @param manifest - A package as the functions' appliesTo read it.
 */
export const declaresOpenSourceLicence = ({ manifest }: PackageManifest): boolean =>
  getOpenSourceLicence(manifestSchema.parse(manifest).license) !== undefined
