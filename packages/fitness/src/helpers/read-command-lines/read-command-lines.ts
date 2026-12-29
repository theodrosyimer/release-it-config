/**
 * The command lines a project's packages ship, read by the functions that hold the CLI design
 * note's rules (interaction-capability/*): each package whose package.json declares a bin, or each
 * package the run gives them, with the command line its recorded contract describes, and the
 * prd.json files that specify it.
 */
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

import { z } from 'zod'

import type { StoppedRule } from '#/helpers/apply-pending-list/apply-pending-list'
import { parseJson } from '#/helpers/parse-json/parse-json'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import { RECORD_PATH } from '#/helpers/read-workspace-packages/read-workspace-packages'
import type { PackageManifest } from '#/runner/check/check'

// A command as a recorded contract describes it: what it writes, as written
const commandSchema = z.object({ writes: z.unknown().optional() })

// A fault as a recorded contract describes it: its fix, or where to look when none is known
const faultSchema = z.object({ fix: z.unknown().optional(), see: z.unknown().optional() })

// The part of a recorded contract these functions read: its command line
const recordSchema = z.object({
  commandLine: z.object({
    commands: z.record(z.string(), commandSchema).default({}),
    options: z.record(z.string(), z.unknown()).default({}),
    faults: z.record(z.string(), faultSchema).optional(),
  }),
})

/** A command line as its package's recorded contract describes it. */
export type CommandLine = z.infer<typeof recordSchema>['commandLine']

/** A package that ships a command line: its folder, and what its contract and its specs say. */
export type CommandLinePackage = {
  /** The package's folder, from the project's root; `.` for the root. */
  readonly path: string
  /** Its recorded command line; none when the contract records none, or no contract exists. */
  readonly commandLine: CommandLine | undefined
  /** The text of each prd.json under its folder, a nested package's left out. */
  readonly specifications: ReadonlyArray<string>
}

// The part of a package's manifest these functions read: whether it ships a command line
const manifestSchema = z.object({ bin: z.unknown().optional() })

/**
 * Whether a package ships a command line: its package.json declares a bin. The appliesTo of every
 * function that holds the CLI design note's rules.
 *
 * @param manifest - The package, as the run read it.
 */
export const shipsCommandLine = ({ manifest }: PackageManifest): boolean =>
  manifestSchema.safeParse(manifest).data?.bin !== undefined

// The folder of the nearest package.json at or above a file: the package it belongs to
const getOwner = (packages: ReadonlyArray<string>, path: string): string | undefined => {
  const folder = dirname(path)

  if (packages.includes(folder)) return folder

  return folder === '.' ? undefined : getOwner(packages, folder)
}

/**
 * The packages of a project that ship a command line, in their folders' order.
 *
 * @param root - The project's root.
 * @param files - The files git lists under it.
 * @param only - The packages the run gives the function, the owner's overrides applied: read
 *   whatever they hold; without it, the packages that declare a bin.
 */
export const readCommandLines = (
  root: string,
  files: ReadonlyArray<string>,
  only?: ReadonlyArray<string>,
): Array<CommandLinePackage> => {
  const manifests = readPackageManifests(root)
  const packages = manifests.map(({ path }) => path)
  const fileSet = new Set(files)

  return manifests
    .filter((manifest) =>
      only === undefined ? shipsCommandLine(manifest) : only.includes(manifest.path),
    )
    .map(({ path: folder }) => {
      const record = join(folder, RECORD_PATH)
      const commandLine = fileSet.has(record)
        ? recordSchema.safeParse(parseJson(readFileSync(join(root, record), 'utf8'))).data
            ?.commandLine
        : undefined
      const specifications = files
        .filter((path) => basename(path) === 'prd.json' && getOwner(packages, path) === folder)
        .map((path) => readFileSync(join(root, path), 'utf8'))

      return { path: folder, commandLine, specifications }
    })
}

/**
 * The rules that read a command line, stopped for each package whose recorded contract describes
 * none: command grammar reports the failure, once, and each other function that its rules did not run.
 *
 * @param commandLines - The packages that ship a command line.
 * @param rules - The function's rules that read it.
 */
export const stopUnrecorded = (
  commandLines: ReadonlyArray<CommandLinePackage>,
  rules: ReadonlyArray<string>,
): Array<StoppedRule> =>
  commandLines
    .filter(({ commandLine }) => commandLine === undefined)
    .flatMap(({ path }) =>
      rules.map((rule) => ({
        rule,
        path,
        by: { path, problem: 'its recorded contract does not describe its command line' },
      })),
    )
