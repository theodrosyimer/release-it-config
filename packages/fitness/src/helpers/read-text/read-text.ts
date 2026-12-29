/** The text of a file of the project, read from disk once in a check run, whatever functions ask for it. */
import { readFileSync } from 'node:fs'

import { createRunMemory } from '#/helpers/run-memory/run-memory'

const remember = createRunMemory<string>()

/**
 * The text of a file.
 *
 * @param file - The file's absolute path.
 */
export const readText = (file: string): string => remember(file, () => readFileSync(file, 'utf8'))
