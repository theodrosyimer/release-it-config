/**
 * The pending lists a setup starts (prd.json fitness/setup/pending-lists): a function new to the
 * project lists its current failures, so the project starts from what it breaks today and the list
 * only shrinks (claude-code's rules/new-convention-ships-with-its-check.md). In a project set up
 * already, code being written is no part of what it breaks today: its failures are left to fix.
 * A list the project holds loses the entries that no longer fail, and never gains one: another
 * tool's setup, run between two of this one, may have fixed what the first one listed.
 */
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { listChangedFiles } from '@thyi/affected-files'
import { z } from 'zod'

import { parseJson } from '#/helpers/parse-json/parse-json'
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import { composeCheck } from '#/runner/compose-checks/compose-checks'
import { getPendingListPath } from '#/runner/fitness-config/fitness-config'
import type { FitnessConfig, FunctionName } from '#/runner/fitness-config/fitness-config'
import { runChecks } from '#/runner/run-checks/run-checks'

// The files not committed yet, or changed since: the code being written
const listCodeBeingWritten = (root: string): ReadonlySet<string> => {
  try {
    return new Set(listChangedFiles(root))
  } catch {
    // With no commit, git cannot say which files are new
    return new Set()
  }
}

const listSchema = z.array(z.object({ rule: z.string(), path: z.string() }))

const writeList = (path: string, entries: z.infer<typeof listSchema>): void => {
  writeFileSync(path, `${JSON.stringify(entries, null, 2)}\n`)
}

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

/**
 * Writes the pending list of each function installed that the project does not list yet, drops the
 * entries of the others that no longer fail, and deletes
 * the list of one that is not: fitness no longer ships it, or no package of the project needs it.
 *
 * @param root - The project's root.
 * @param config - The project's configuration, as its schema parsed it.
 * @param functions - The functions installed.
 * @param isSetUp - Whether the project was set up before this run.
 */
export const writePendingLists = async (
  root: string,
  config: FitnessConfig,
  functions: ReadonlyArray<FunctionName>,
  isSetUp: boolean,
): Promise<void> => {
  const listed = new Set<string>(functions.map(getPendingListPath))

  // A list of a function that is not installed checks nothing
  for (const path of globSync('fitness/pending/**/*.json', { cwd: root }))
    if (!listed.has(path)) rmSync(join(root, path))

  const beingWritten = isSetUp ? listCodeBeingWritten(root) : new Set<string>()
  // The packages each function's appliesTo reads, and the owner's overrides of it
  const applicability = { packages: readPackages(root), overrides: config.overrides }

  for (const name of functions) {
    const path = join(root, getPendingListPath(name))
    // Run as check runs it: a function that applies to no package of the project is not run
    const run = async () =>
      (await runChecks([composeCheck(config, name)], root, undefined, applicability)).failures

    if (existsSync(path)) {
      await dropFixedEntries(path, name, run)
      continue
    }

    // The function's own failures; the runner's, such as its list being missing, are not listed
    const entries = (await run())
      .filter(({ rule }) => rule.startsWith(`${name}/`))
      .filter(({ path: failurePath }) => !beingWritten.has(failurePath))
      .map(({ rule, path: failurePath }) => ({ rule, path: failurePath }))

    mkdirSync(dirname(path), { recursive: true })
    writeList(path, entries)
  }
}
