/**
 * The tests a project's own Vitest names, none of them run, read by the function that links each
 * test to its slice (prd.json fitness/requirements/traceability/test-names). Vitest is asked for them,
 * so no name of a project's Vitest projects is written here or given by the project.
 */
import { z } from 'zod'

import {
  askVitestProgram,
  listConfigurations,
} from '#/helpers/read-vitest-projects/read-vitest-projects'

// A test: the titles of the blocks it sits in, from the outermost, and whether Vitest runs it, which
// it does not for one a skip, a todo or a condition stops
export const vitestTestSchema = z.object({
  ancestors: z.array(z.string()).readonly(),
  runs: z.boolean(),
})

export type VitestTest = Readonly<z.infer<typeof vitestTestSchema>>

/** What the program that asks Vitest answers when it is asked for tests. */
export const testsSchema = z.object({
  tests: z.array(vitestTestSchema).readonly(),
  unloaded: z.array(z.string()).readonly(),
  uninstalled: z.array(z.string()).readonly(),
  unread: z.array(z.string()).readonly(),
  // Given only when a Vitest stopped: the configuration, and the first line of its error
  stopped: z
    .array(z.object({ configuration: z.string(), error: z.string() }).readonly())
    .readonly()
    .optional(),
})

/**
 * The tests of every Vitest project, the configurations Vitest cannot load, and those whose folder
 * loads no Vitest, each from the root; and, once the test files are loaded, those Vitest cannot read
 * the tests of; and the configurations whose Vitest stopped before it loaded any.
 */
export type VitestTests = Readonly<z.infer<typeof testsSchema>>

/**
 * How the tests are read: `parsed`, from the text of each test file and of the scenarios file it calls,
 * in about a second; or `loaded`, each test file executed up to its tests, which also finds a title
 * built from a value and takes several times as long.
 */
export type TestReading = 'parsed' | 'loaded'

/**
 * The tests of each Vitest configuration of the project.
 *
 * @param root - The project's root, inside a git work tree.
 * @param reading - How the tests are read.
 */
export const readVitestTests = (root: string, reading: TestReading): VitestTests =>
  testsSchema.parse(askVitestProgram(root, `${reading}-tests`, listConfigurations(root)))
