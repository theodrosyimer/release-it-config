/**
 * The pending lists a setup starts (prd.json fitness/setup/pending-lists): a function new to the
 * project lists its current failures, so the project starts from what it breaks today and the list
 * only shrinks (rules/new-convention-ships-with-its-check.md). A list the project holds
 * loses the entries that no longer fail, and gains only what a convention new to it finds: a failure
 * the fitness it was set up from does not report.
 */
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { z } from 'zod'

import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { parseJson } from '#/helpers/parse-json/parse-json'
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import { composeCheck } from '#/runner/compose-checks/compose-checks'
import { getPendingListPath } from '#/runner/fitness-config/fitness-config'
import type { FitnessConfig, FunctionName } from '#/runner/fitness-config/fitness-config'
import { runChecks } from '#/runner/run-checks/run-checks'

// The function whose conventions are the prd skill's, never fitness's
const SPEC_VALIDITY = 'requirements/traceability/spec-validity'

const listSchema = z.array(z.object({ rule: z.string(), path: z.string() }))

const writeList = (path: string, entries: ReadonlyArray<ListedEntry>): void => {
  writeFileSync(path, `${JSON.stringify(entries, null, 2)}\n`)
}

// The entries of the failures, each rule and path once: an entry covers every failure of the two
const toEntries = (failures: ReadonlyArray<ListedEntry>): Array<ListedEntry> => [
  ...new Map(
    failures.map(({ rule, path }) => [`${rule} ${path}`, { rule, path }] as const),
  ).values(),
]

/**
 * Drops the entries of a list that no longer fail. The run with the list says of which files; the
 * run without it, of which rules, since a file may hold an entry of several.
 */
const dropFixedEntries = async (
  path: string,
  name: FunctionName,
  run: () => Promise<ReadonlyArray<{ readonly rule: string; readonly path: string }>>,
): Promise<void> => {
  const text = readFileSync(path, 'utf8')
  const list = listSchema.safeParse(parseJson(text))

  // A list the check cannot read is the check's to report, and an empty one has nothing to lose
  if (!list.success || list.data.length === 0) return
  const fixedPaths = new Set(
    (await run())
      .filter(({ rule }) => rule === `${name}/pending-entry-fixed`)
      .map((failure) => failure.path),
  )

  if (fixedPaths.size === 0) return

  try {
    writeList(path, [])
    const failures = await run()

    writeList(
      path,
      list.data.filter(
        (entry) =>
          !fixedPaths.has(entry.path) ||
          failures.some(({ rule, path: failed }) => rule === entry.rule && failed === entry.path),
      ),
    )
  } catch (error: unknown) {
    writeFileSync(path, text)
    throw error
  }
}

/** What a setup knows of the fitness it replaces. */
export type EarlierFitness = {
  /** The failures a function of it reports; none when it cannot run, or when nothing replaces it. */
  readonly run: (name: FunctionName) => ReadonlyArray<ListedEntry> | undefined
  /** Whether the machine's prd skill is another version than the one the project was set up with. */
  readonly isSkillNew: boolean
}

/**
 * Writes the pending list of each function installed that the project does not list yet, drops the
 * entries of the others that no longer fail, adds to them what a new convention finds, and deletes
 * the list of one that is not: fitness no longer ships it, or no package of the project needs it.
 *
 * @param root - The project's root.
 * @param config - The project's configuration, as its schema parsed it.
 * @param functions - The functions installed.
 * @param earlier - The fitness this setup replaces.
 * @param home - The home folder of the machine's user, which holds the prd skill.
 * @returns The entries it listed.
 */
export const writePendingLists = async (
  root: string,
  config: FitnessConfig,
  functions: ReadonlyArray<FunctionName>,
  earlier: EarlierFitness,
  home: string,
): Promise<ReadonlyArray<ListedEntry>> => {
  const listed = new Set<string>(functions.map(getPendingListPath))

  // A list of a function that is not installed checks nothing
  for (const path of globSync('.fitness/pending/**/*.json', { cwd: root }))
    if (!listed.has(path)) rmSync(join(root, path))

  const added: Array<ListedEntry> = []
  // The packages each function's appliesTo reads, and the owner's overrides of it
  const applicability = { packages: readPackages(root), overrides: config.overrides }

  for (const name of functions) {
    const path = join(root, getPendingListPath(name))
    // Run as check runs it: a function that applies to no package of the project is not run
    const run = async () =>
      (await runChecks([composeCheck(config, name, home)], root, undefined, applicability)).failures
    // The function's own failures its list does not name; the runner's, such as its list being
    // missing, are not listed
    const findUnlisted = async () =>
      toEntries(
        (await run()).filter(
          ({ rule }) => rule.startsWith(`${name}/`) && rule !== `${name}/pending-entry-fixed`,
        ),
      )

    if (!existsSync(path)) {
      const entries = await findUnlisted()

      mkdirSync(dirname(path), { recursive: true })
      writeList(path, entries)
      added.push(...entries)
      continue
    }

    await dropFixedEntries(path, name, run)
    const list = listSchema.safeParse(parseJson(readFileSync(path, 'utf8')))

    // A list the check cannot read is the check's to report
    if (!list.success) continue
    const unlisted = await findUnlisted()

    if (unlisted.length === 0) continue
    // Spec validity runs the machine's skill, so the earlier function would report the same
    const known = name === SPEC_VALIDITY && earlier.isSkillNew ? [] : earlier.run(name)

    if (known === undefined) continue
    const found = unlisted.filter(
      (entry) =>
        !known.some(({ rule, path: failed }) => rule === entry.rule && failed === entry.path),
    )

    if (found.length === 0) continue
    writeList(path, [...list.data, ...found])
    added.push(...found)
  }

  return added
}
