/**
 * One function of the fitness a project's copy holds, run before the setup replaces it (prd.json
 * fitness/setup/pending-lists): what it reports is what the project already broke, so only what this
 * fitness reports beside it comes from a new convention.
 */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

import { z } from 'zod'

import { COPY_FOLDER } from '#/helpers/copy-record/copy-record'
import { parseJson } from '#/helpers/parse-json/parse-json'

const failuresSchema = z.array(z.object({ rule: z.string(), path: z.string() }))

// A run that passes answers its result, one that does not an error holding its failures
const answerSchema = z.union([
  z.object({ failures: failuresSchema }).transform(({ failures }) => failures),
  z
    .object({ error: z.object({ failures: failuresSchema }) })
    .transform(({ error }) => error.failures),
])

/**
 * The failures the earlier function reports; none when it cannot run, as in a copy whose dependencies
 * are not installed: nothing then says which failures are new.
 *
 * @param root - The project's root.
 * @param name - The function.
 */
export const runEarlierFunction = (
  root: string,
  name: string,
): z.infer<typeof failuresSchema> | undefined => {
  // ArchUnitTS throws when it sees Vitest's variable
  const { VITEST: _vitest, ...env } = process.env
  const run = spawnSync(
    process.execPath,
    [
      join(root, COPY_FOLDER, 'src/runner/command-line/command-line.cli.ts'),
      ...['project', 'check', '--function', name, '--root', root],
    ],
    { cwd: root, encoding: 'utf8', env, maxBuffer: Number.POSITIVE_INFINITY },
  )
  const failures = answerSchema.safeParse(parseJson(run.stdout)).data

  // A function that threw judged nothing
  return failures?.some(({ rule }) => rule === 'runner/run-checks/check-threw') === true
    ? undefined
    : failures
}
