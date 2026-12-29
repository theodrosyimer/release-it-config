/**
 * The tests a test file declares, read from its text alone, for a scoped run, which starts no Vitest
 * (prd.json fitness/requirements/traceability/code-without-spec). What the text does not say is left
 * unsaid: a title built as the file loads, and the blocks around a function that declares tests.
 */
import * as ts from 'typescript'

import { resolveConstant } from '#/helpers/resolve-constant/resolve-constant'

/** A test as its file writes it: undefined for each title the text does not give the value of. */
export type WrittenTest = {
  /** The titles of the blocks it sits in, from the outermost. */
  readonly ancestors: ReadonlyArray<string | undefined>
  readonly title: string | undefined
  /** False when a skip or a todo stops it; a condition is left to the full run. */
  readonly runs: boolean
}

// A call of describe or it: the name it starts by, and what is chained to it, describe.skip.each
type BlockCall = { readonly name: string; readonly modifiers: ReadonlyArray<string> }

const readCallee = (node: ts.Node): BlockCall | undefined => {
  if (ts.isIdentifier(node)) return { name: node.text, modifiers: [] }

  // describe.each(…)(title), and describe.each`…`(title)
  if (ts.isCallExpression(node)) return readCallee(node.expression)

  if (ts.isTaggedTemplateExpression(node)) return readCallee(node.tag)

  if (!ts.isPropertyAccessExpression(node)) return undefined
  const callee = readCallee(node.expression)

  return callee && { ...callee, modifiers: [...callee.modifiers, node.name.text] }
}

const SUITES = ['describe', 'suite']

const TESTS = ['it', 'test']

// A title of a table of cases, which each case fills: 'Scenario: %s', 'a $name'
const isFilledByCase = ({ modifiers }: BlockCall, title: string): boolean =>
  modifiers.some((modifier) => ['each', 'for'].includes(modifier)) && /[%$]/.test(title)

const readTitle = (call: BlockCall, node: ts.Node): string | undefined => {
  const value = resolveConstant(node)

  return ts.isStringLiteralLike(value) && !isFilledByCase(call, value.text) ? value.text : undefined
}

// A function with a name of its own, which a call elsewhere runs: the text does not say in which block
const isNamedFunction = (node: ts.Node): boolean =>
  ts.isFunctionDeclaration(node) ||
  ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    ts.isVariableDeclaration(node.parent))

/**
 * The tests a file declares.
 *
 * @param path - The file's path.
 * @param text - Its text.
 */
export const readWrittenTests = (path: string, text: string): Array<WrittenTest> => {
  const tests: Array<WrittenTest> = []

  const visit = (node: ts.Node, ancestors: WrittenTest['ancestors'], runs: boolean): void => {
    const call = ts.isCallExpression(node) ? readCallee(node.expression) : undefined
    const [title, ...others] = ts.isCallExpression(node) ? node.arguments : []

    if (call === undefined || title === undefined || ![...SUITES, ...TESTS].includes(call.name)) {
      const inside = isNamedFunction(node) ? [...ancestors, undefined] : ancestors
      ts.forEachChild(node, (child) => {
        visit(child, inside, runs)
      })

      return
    }
    const stillRuns = runs && !call.modifiers.some((name) => ['skip', 'todo'].includes(name))
    const written = readTitle(call, title)

    if (TESTS.includes(call.name)) {
      tests.push({ ancestors, title: written, runs: stillRuns })

      return
    }

    for (const other of others) visit(other, [...ancestors, written], stillRuns)
  }

  visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true), [], true)

  return tests
}
