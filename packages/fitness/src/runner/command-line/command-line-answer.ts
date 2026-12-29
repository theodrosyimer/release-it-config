/**
 * What fitness's commands answer: `@thyi/command-line`'s answer, each failure of an error one of fitness's
 * own. contract lets a failure leave its characteristic out, for the tools that protect none; here a
 * failure without one does not compile (the fitness-functions note, "What every fitness function
 * returns").
 */
import type { Answer, Fault } from '@thyi/command-line'

import type { Failure } from '#/runner/check/check'
import type { FaultCode } from '#/runner/command-line/command-line-definition'

/** A fault of a command, by its code, its failures fitness's. */
export interface FitnessFault<Code extends FaultCode = FaultCode> extends Omit<
  Fault<Code>,
  'failures'
> {
  readonly failures?: ReadonlyArray<Failure>
}

/** What a command of fitness answers. */
export type FitnessAnswer =
  | Extract<Answer, { readonly _tag: 'Done' }>
  | { readonly _tag: 'Refused'; readonly fault: FitnessFault }
  // The same error as a refusal prints, its records in the order given: a refusal sorts them
  | {
      readonly _tag: 'Stopped'
      readonly value: { readonly error: FitnessFault }
      readonly text: ReadonlyArray<string>
    }
