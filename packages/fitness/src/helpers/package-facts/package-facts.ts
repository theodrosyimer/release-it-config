/**
 * What a package holds, by its package.json or by its files, the facts the functions' appliesTo read (prd.json
 * fitness/runner/applies-to).
 */
import { z } from 'zod'

import type { Package, PackageManifest } from '#/runner/check/check'

const namesSchema = z.record(z.string(), z.string()).default({})
const manifestSchema = z.object({
  dependencies: namesSchema,
  devDependencies: namesSchema,
  scripts: namesSchema,
  engines: z.object({ node: z.string().optional() }).optional(),
  license: z.string().optional(),
  exports: z.unknown().optional(),
})

// Whether a package declares, for its code or its tests, a dependency whose name matches
const declaresDependency = (
  { manifest }: PackageManifest,
  matches: (name: string) => boolean,
): boolean => {
  const { dependencies, devDependencies } = manifestSchema.parse(manifest)

  return [...Object.keys(dependencies), ...Object.keys(devDependencies)].some(matches)
}

/** Whether a package runs mutation tests: a test:mutation script, or Stryker itself. */
export const runsMutationTests = (manifest: PackageManifest): boolean =>
  manifestSchema.parse(manifest.manifest).scripts['test:mutation'] !== undefined ||
  declaresDependency(manifest, (name) => name === '@stryker-mutator/core')

/** Whether a package tests properties. */
export const declaresFastCheck = (manifest: PackageManifest): boolean =>
  declaresDependency(manifest, (name) => name === 'fast-check')

/** Whether a package stores events with Emmett, by any of its packages. */
export const declaresEmmett = (manifest: PackageManifest): boolean =>
  declaresDependency(manifest, (name) => name.startsWith('@event-driven-io/emmett'))

/** Whether a package declares a package of OpenTelemetry's own. */
export const declaresOpenTelemetry = (manifest: PackageManifest): boolean =>
  declaresDependency(manifest, (name) => name.startsWith('@opentelemetry/'))

/** Whether a package is a NestJS app. */
export const declaresNest = (manifest: PackageManifest): boolean =>
  declaresDependency(manifest, (name) => name === '@nestjs/core')

/** Whether a package says what others may import of it. */
export const declaresExports = ({ manifest }: PackageManifest): boolean =>
  manifestSchema.parse(manifest).exports !== undefined

/** Whether a package declares a licence, UNLICENSED included. */
export const declaresLicence = ({ manifest }: PackageManifest): boolean =>
  manifestSchema.parse(manifest).license !== undefined

/** Whether a package declares a script of the name given. */
export const holdsScript =
  (name: string) =>
  ({ manifest }: PackageManifest): boolean =>
    manifestSchema.parse(manifest).scripts[name] !== undefined

/** Whether a package says which Node it runs on. */
export const declaresNodeRange = ({ manifest }: PackageManifest): boolean =>
  manifestSchema.parse(manifest).engines?.node !== undefined

/** Whether a package declares one of the dependencies given. */
export const declares =
  (...names: ReadonlyArray<string>) =>
  (manifest: PackageManifest): boolean =>
    declaresDependency(manifest, (name) => names.includes(name))

/** Whether a package ships one of the dependencies given: its devDependencies are its tests' and tools'. */
export const ships =
  (...names: ReadonlyArray<string>) =>
  ({ manifest }: PackageManifest): boolean =>
    names.some((name) => name in manifestSchema.parse(manifest).dependencies)

/** Whether a package ships React, for the web or for a phone. */
export const shipsReact = ships('react', 'react-dom', 'react-native')

/** Whether a package holds a file whose path ends as one of those given; a leading `/` asks for a whole name. */
export const holdsFile =
  (...endings: ReadonlyArray<string>) =>
  ({ files }: Package): boolean =>
    files.some((path) => endings.some((ending) => `/${path}`.endsWith(ending)))

const declaresPostgresClient = declares(
  'pg',
  'postgres',
  'drizzle-orm',
  '@event-driven-io/emmett-postgresql',
)
const holdsSqlFile = holdsFile('.sql')

/** Whether a package queries PostgreSQL: it declares a client of it, or holds a .sql file. */
export const queriesPostgres = (applied: Package): boolean =>
  declaresPostgresClient(applied) || holdsSqlFile(applied)
