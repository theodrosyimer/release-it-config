/**
 * What a node stands for when its value is written in another source, read by the functions that
 * judge the options a library is given: a constant, or what a function of the project returns.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { findImport } from '#/helpers/find-import/find-import'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import { resolveConstant } from '#/helpers/resolve-constant/resolve-constant'

/** What a node stands for, itself when the sources do not say. */
export type Resolve = (node: ts.Node) => ts.Node

/**
 * What a name stands for, an import followed to the one source that declares it.
 *
 * @param sources - The sources an import may reach.
 */
export const createResolve = (sources: ReadonlyArray<ParsedSource>): Resolve => {
  const resolve: Resolve = (node) => {
    const value = resolveConstant(node)
    const imported = ts.isIdentifier(value)
      ? findImport(value.getSourceFile(), value.text)
      : undefined

    if (imported === undefined) return value
    const [declared, ...others] = sources
      .flatMap(({ file }) => collectNodes(file))
      .filter(ts.isVariableDeclaration)
      .filter(({ name }) => name.getText() === imported.name)

    return declared?.initializer === undefined || others.length > 0
      ? value
      : resolve(declared.initializer)
  }

  return resolve
}

type WithBody =
  | ts.ArrowFunction
  | ts.FunctionExpression
  | ts.FunctionDeclaration
  | ts.MethodDeclaration

const hasBody = (node: ts.Node): node is WithBody =>
  ts.isArrowFunction(node) ||
  ts.isFunctionExpression(node) ||
  ts.isFunctionDeclaration(node) ||
  ts.isMethodDeclaration(node)

// The value a node returns itself, never through a function inside it
const findReturned = (node: ts.Node): ts.Expression | undefined => {
  if (ts.isReturnStatement(node)) return node.expression

  return ts.isFunctionLike(node) ? undefined : ts.forEachChild(node, findReturned)
}

/** What a function returns: an arrow's own expression, else its first return; none for any other node. */
export const getReturned = (node: ts.Node): ts.Expression | undefined => {
  if (!hasBody(node) || node.body === undefined) return undefined

  return ts.isBlock(node.body) ? ts.forEachChild(node.body, findReturned) : node.body
}

// How many calls are followed one into the other: a function that calls itself ends there
const LIMIT = 8

/**
 * What a node stands for, a call followed to what the function returns: the options
 * `getSentryOptions(config)` builds in a file of their own.
 *
 * @param sources - The sources a function may be declared in.
 */
export const createResultResolve = (sources: ReadonlyArray<ParsedSource>): Resolve => {
  const resolveName = createResolve(sources)
  const functions = sources.flatMap(({ file }) => file.statements).filter(ts.isFunctionDeclaration)

  // A function declared in another source, which createResolve leaves as its imported name
  const findFunction = (node: ts.Node): ts.Node => {
    const imported = ts.isIdentifier(node) ? findImport(node.getSourceFile(), node.text) : undefined
    const [declared, ...others] = functions.filter(
      ({ name }) => imported !== undefined && name?.text === imported.name,
    )

    return declared === undefined || others.length > 0 ? node : declared
  }

  const follow = (node: ts.Node, left: number): ts.Node => {
    if (ts.isParenthesizedExpression(node) || ts.isAwaitExpression(node))
      return follow(node.expression, left)
    const value = findFunction(resolveName(node))

    if (ts.isParenthesizedExpression(value)) return follow(value, left)

    if (!ts.isCallExpression(value) || left === 0) return value
    const returned = getReturned(follow(value.expression, left - 1))

    return returned === undefined ? value : follow(returned, left - 1)
  }

  return (node) => follow(node, LIMIT)
}
