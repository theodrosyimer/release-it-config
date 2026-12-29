/** How a test starts this package's code in a Node of its own: its source, or the file the build wrote. */
import { resolve } from 'node:path'

import { COMPILED_OUTPUT } from '@thyi/test-config'

/** Node's words that choose the source; none on the compiled output. */
export const createConditionWordsFixture = (): Array<string> =>
  process.env[COMPILED_OUTPUT.variable] === undefined ? ['--conditions=@repo/source'] : []

/** Node's words that run the command line. */
export const createCommandLineWordsFixture = (): Array<string> => {
  const conditions = createConditionWordsFixture()

  return conditions.length > 0
    ? [...conditions, resolve(import.meta.dirname, 'cli.ts')]
    : [resolve(import.meta.dirname, '../dist/cli.js')]
}
