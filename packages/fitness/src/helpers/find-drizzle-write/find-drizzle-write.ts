/** Drizzle's writes, read by the functions that ask whether code changes a table. */
import * as ts from 'typescript'

// Each write and the call that follows it, which a Map's delete(…) and a hash's update(…) have not
const WRITES = [
  { method: 'update', next: 'set', verb: 'updates' },
  { method: 'insert', next: 'values', verb: 'inserts into' },
  { method: 'delete', next: 'where', verb: 'deletes from' },
] as const

/**
 * What a call does to a table through Drizzle, update(…).set, insert(…).values or delete(…).where,
 * as a verb; none for any other call.
 */
export const findDrizzleWrite = ({ expression, parent }: ts.CallExpression): string | undefined =>
  ts.isPropertyAccessExpression(expression) && ts.isPropertyAccessExpression(parent)
    ? WRITES.find(
        ({ method, next }) => expression.name.text === method && parent.name.text === next,
      )?.verb
    : undefined
