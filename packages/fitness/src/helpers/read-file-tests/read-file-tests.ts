/**
 * The tests a test file runs, for a scoped run, which starts no Vitest: those its text declares, and
 * those of the scenarios file it calls (naming-conventions, "Test names"), shared by the functions that
 * trace a file or a test to its spec.
 */
import { readWrittenTests } from '#/helpers/read-written-tests/read-written-tests'
import type { WrittenTest } from '#/helpers/read-written-tests/read-written-tests'

/** A slice's scenarios, written once, which each test level calls. */
export const SCENARIOS_FILE = /\.scenarios\.[cm]?[jt]sx?$/

/**
 * The tests of a test file, each with it.
 *
 * @param file - The test file, from the root.
 * @param readText - The text of a file of the project.
 * @param imported - The files it imports.
 */
export const readFileTests = (
  file: string,
  readText: (path: string) => string,
  imported: ReadonlyArray<string>,
): Array<WrittenTest & { readonly file: string }> => {
  const tests = [file, ...imported.filter((path) => SCENARIOS_FILE.test(path))].flatMap((path) =>
    readWrittenTests(path, readText(path)),
  )

  // A file that shows no test calls a function that declares them, in blocks its text does not say
  return (
    tests.length === 0 ? [{ ancestors: [undefined], title: undefined, runs: true }] : tests
  ).map((test) => ({ ...test, file }))
}
