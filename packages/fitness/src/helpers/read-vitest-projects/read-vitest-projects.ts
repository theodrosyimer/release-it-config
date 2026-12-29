/**
 * The projects a project's own Vitest resolves, read by the functions that compare a test with what
 * runs it (prd.json fitness/delivery/verification/property-time-limit). Vitest is asked, never its
 * configuration's text: a factory, a spread, another root and Vitest's defaults all count.
 */
import { spawnSync } from 'node:child_process'
import { basename, dirname, join } from 'node:path'

import { z } from 'zod'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { createRunMemory } from '#/helpers/run-memory/run-memory'

// What the program that asks Vitest answers
const vitestProjectSchema = z.object({
  configuration: z.string(),
  testFiles: z.array(z.string()).readonly(),
  setupFiles: z.array(z.object({ path: z.string(), text: z.string() }).readonly()).readonly(),
  testTimeout: z.number(),
})

/**
 * A Vitest project, each path from the project's root: the configuration file that declares it, the
 * test files it runs, the files Vitest runs before each of them, an installed package's among them,
 * and the timeout of a test that sets none, in milliseconds.
 */
export type VitestProject = Readonly<z.infer<typeof vitestProjectSchema>>

const answerSchema = z.object({
  projects: z.array(vitestProjectSchema).readonly(),
  unloaded: z.array(z.string()).readonly(),
})

/** The projects Vitest resolves, and the configurations it cannot load, each from the root. */
export type VitestAnswer = Readonly<z.infer<typeof answerSchema>>

// The configuration Vitest finds in a folder by itself; one with a qualifier (vitest.config.unit.ts)
// is run through a configuration that lists it
const CONFIGURATION_NAME = /^vitest\.config\.[cm]?[jt]s$/

/** A configuration with a qualifier, vitest.config.control.ts, which a script runs by its name. */
export const NAMED_CONFIGURATION = /^vitest\.config\.[^.]+\.[cm]?[jt]s$/

/** The configurations of a project, by their names, each from the root. */
export const listConfigurations = (root: string, name = CONFIGURATION_NAME): Array<string> =>
  listFilesOnDisk(root).filter((path) => name.test(basename(path)))

type VitestQuestion = 'projects' | 'parsed-tests' | 'loaded-tests'

const startVitestProgram = (
  root: string,
  kind: VitestQuestion,
  configurations: ReadonlyArray<string>,
): unknown => {
  const answer = spawnSync(
    process.execPath,
    [join(import.meta.dirname, 'read-vitest-projects.cli.ts'), root, kind, ...configurations],
    {
      encoding: 'utf8',
      // Every test of a project, on the third output: past the 1 MiB a process is given by default
      maxBuffer: Number.POSITIVE_INFINITY,
      // The variables Vitest's own command line sets; no NODE_PATH, which pnpm sets for the command it
      // runs and which would load another package's Vitest
      env: { ...process.env, NODE_ENV: 'test', TEST: 'true', VITEST: 'true', NODE_PATH: undefined },
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    },
  )

  if (answer.status !== 0) throw new Error(answer.stderr)

  return JSON.parse(answer.output[3] ?? '')
}

// A question asked again in one check run is answered once: each start of the program loads Vitest
const rememberAnswer = createRunMemory<unknown>()

/**
 * Asks the project's own Vitest, in a process of its own, for the projects of the configurations
 * given or for their tests, and gives its answer unread.
 */
export const askVitestProgram = (
  root: string,
  kind: VitestQuestion,
  configurations: ReadonlyArray<string>,
): unknown =>
  rememberAnswer([root, kind, ...configurations].join('\n'), () =>
    startVitestProgram(root, kind, configurations),
  )

/**
 * The projects each Vitest configuration of the project resolves to.
 *
 * @param root - The project's root, inside a git work tree.
 * @param files - The files whose projects are wanted, each from the root: only the configurations in a
 * folder above one are asked; every configuration when none is given.
 * @param name - The configurations to ask, by their names; those Vitest finds by itself by default.
 */
export const readVitestProjects = (
  root: string,
  files?: ReadonlyArray<string>,
  name = CONFIGURATION_NAME,
): VitestAnswer => {
  const configurations = listConfigurations(root, name).filter(
    (path) => files === undefined || files.some((file) => isInScope([dirname(path)], file)),
  )

  // No process is started to ask about nothing
  if (configurations.length === 0) return { projects: [], unloaded: [] }

  return answerSchema.parse(askVitestProgram(root, 'projects', configurations))
}
