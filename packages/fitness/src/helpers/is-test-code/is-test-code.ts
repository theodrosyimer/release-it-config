/**
 * Whether a file is test code, which a rule about the project's own code does not read: a test and
 * what serves one, by its suffix (naming-conventions, Infrastructure & Testing), or a file of a
 * folder that holds nothing else.
 */

const TEST_FILE =
  /\.(?:test|probe|fixture|arbitrary|fake|stub|driver|http-driver|dsl|scenarios)\.tsx?$/

// src/test/, a probes/ folder, and the files beside an integration test, main.integration/
const TEST_FOLDER = /(?:^|\/)(?:probes|tests?|[^/]*\.integration)\//

/**
 * Whether a file is test code.
 *
 * @param path - The file, from the project's root.
 */
export const isTestCode = (path: string): boolean => TEST_FILE.test(path) || TEST_FOLDER.test(path)

// The suffix of a test and of what serves one, whatever the language: container-state.test.sh
const TEST_FILE_IN_ANY_LANGUAGE =
  /\.(?:test|probe|fixture|arbitrary|fake|stub|driver|http-driver|dsl|scenarios)\.\w+$/

/**
 * Whether a file is test code, whatever its language.
 *
 * @param path - The file, from the project's root.
 */
export const isTestCodeInAnyLanguage = (path: string): boolean =>
  TEST_FILE_IN_ANY_LANGUAGE.test(path) || TEST_FOLDER.test(path)
