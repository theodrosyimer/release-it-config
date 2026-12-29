/**
 * The tests a project's own Vitest names, each with its title and the test file that runs it, read by
 * the functions that trace a file or a test to its spec (prd.json
 * fitness/requirements/traceability/code-without-spec).
 */
import { z } from 'zod'

import {
  askVitestProgram,
  listConfigurations,
} from '#/helpers/read-vitest-projects/read-vitest-projects'
import type { TestReading } from '#/helpers/read-vitest-tests/read-vitest-tests'
import { testsSchema, vitestTestSchema } from '#/helpers/read-vitest-tests/read-vitest-tests'

const locatedTestSchema = vitestTestSchema.extend({ file: z.string(), title: z.string() })

/** A test, its title and the test file that runs it, from the root. */
export type LocatedTest = Readonly<z.infer<typeof locatedTestSchema>>

const locatedTestsSchema = testsSchema.extend({ tests: z.array(locatedTestSchema).readonly() })

/** What the project's Vitest answers, each test with its file. */
export type LocatedTests = Readonly<z.infer<typeof locatedTestsSchema>>

/** Asks the project's Vitest for its tests. */
export type ReadTests = (reading: TestReading) => LocatedTests

/**
 * The tests of each Vitest configuration of the project, each with its file.
 *
 * @param root - The project's root, inside a git work tree.
 * @param reading - How the tests are read.
 */
export const readLocatedTests = (root: string, reading: TestReading): LocatedTests =>
  locatedTestsSchema.parse(askVitestProgram(root, `${reading}-tests`, listConfigurations(root)))
