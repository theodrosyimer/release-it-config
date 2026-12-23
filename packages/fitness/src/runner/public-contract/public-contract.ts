/**
 * What a project can do with fitness, as its recorded contract holds it
 * (rules/package-contract-and-its-reference.md; prd.json fitness/runner/command-line): the command
 * line, the configuration a project owns and what a check that passes answers.
 */
import { z } from 'zod'

import { COMMAND_LINE } from '#/runner/command-line/command-line-definition'
import { fitnessConfigSchema } from '#/runner/fitness-config/fitness-config'
import { runResultSchema } from '#/runner/run-checks/run-checks'

/** The JSON Schemas `config schema` answers. */
export const getConfigurationSchemas = () => ({
  // What a project writes: a field with a default may be left out
  configuration: z.toJSONSchema(fitnessConfigSchema, { io: 'input' }),
  runResult: z.toJSONSchema(runResultSchema),
})

/** The contract, as `pnpm contract:record` writes it. */
export const getContractJsonSchemas = () => ({
  commandLine: COMMAND_LINE,
  ...getConfigurationSchemas(),
})
