/**
 * What a check run reads once and keeps for every function that asks for it again, for as long as the
 * run lasts: outside one, every call reads again, since the setup reads files between its own writes.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

// The run in progress, an object of its own that what it remembers is kept by
const runs = new AsyncLocalStorage<object>()

/**
 * Runs a check run, what it reads through a memory read once. It writes no file of the project.
 *
 * @param run - The check run.
 */
export const rememberDuring = async <Result>(run: () => Promise<Result>): Promise<Result> =>
  runs.run({}, run)

/**
 * A memory of one kind of value, by key: given a key again in the same run, it gives the value it
 * gave before.
 */
export const createRunMemory = <Value>(): ((key: string, read: () => Value) => Value) => {
  const valuesByRun = new WeakMap<object, Map<string, { readonly value: Value }>>()

  return (key, read) => {
    const run = runs.getStore()

    if (run === undefined) return read()
    const values = valuesByRun.get(run) ?? new Map<string, { readonly value: Value }>()
    const kept = values.get(key) ?? { value: read() }

    valuesByRun.set(run, values.set(key, kept))

    return kept.value
  }
}
