/** What a step of a setup answers when it stops it: nothing is written, and the error says why. */
export type Refusal<Reason> = { _tag: 'Refused'; error: Reason }

export const refuse = <Reason>(error: Reason): Refusal<Reason> => ({ _tag: 'Refused', error })

/** A step answers a string, or nothing, when it goes on: an object is its refusal. */
export const isRefusal = <Value extends string | undefined, Reason>(
  value: Value | Refusal<Reason>,
): value is Refusal<Reason> => typeof value === 'object'
