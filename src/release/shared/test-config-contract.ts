/**
 * What the setup reads of @thyi/test-config's contract, from the copy the project installs: the
 * scripts its setup writes, the scripts they call that another package owns, the CI budget, and
 * the command that sets a project up. The names come from that copy alone; the words this schema
 * holds are the ones its fields take, so a contract that changes them is refused here, never
 * misread.
 */
import { z } from 'zod'

const testScriptSchema = z.looseObject({
  name: z.string().min(1),
  writtenWhen: z.enum(['always', 'depends-on-react', 'mutating-package', 'set-up-by-fitness']),
})

const calledScriptSchema = z.looseObject({ name: z.string().min(1), setUpBy: z.string().min(1) })

export const testConfigContractSchema = z.object({
  TEST_SCRIPTS: z.array(testScriptSchema),
  CALLED_SCRIPTS: z.array(calledScriptSchema),
  BUDGETS: z.looseObject({ ci: z.looseObject({ seconds: z.number().int().positive() }) }),
  SETUP_COMMAND: z.string().min(1),
})

export type TestConfigContract = z.infer<typeof testConfigContractSchema>
