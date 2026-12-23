/**
 * What a name stands for in its own file, read by the functions that judge a value a source may
 * hold in a constant first: an options object, a filter, a time limit.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'

// Whether a node declares a name: a variable, a parameter, a destructured element, a function
const declaresName = (node: ts.Node, name: string): boolean =>
  (ts.isVariableDeclaration(node) ||
    ts.isParameter(node) ||
    ts.isBindingElement(node) ||
    ts.isFunctionDeclaration(node)) &&
  node.name !== undefined &&
  ts.isIdentifier(node.name) &&
  node.name.text === name

const isConst = (node: ts.VariableDeclaration): boolean =>
  (ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const) !== 0

/**
 * The value a node stands for: a name's, when its file declares it once, as a constant or a
 * function; an `as` or `satisfies` expression's own value; any other node itself. A name declared
 * twice is left as it is, since the syntax alone does not say which one it means.
 *
 * @param node - A node of a parsed source, its parents set.
 */
export const resolveConstant = (node: ts.Node): ts.Node => {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return resolveConstant(node.expression)

  if (!ts.isIdentifier(node)) return node
  const [declaration, ...others] = collectNodes(node.getSourceFile()).filter((candidate) =>
    declaresName(candidate, node.text),
  )

  if (declaration === undefined || others.length > 0) return node

  if (ts.isFunctionDeclaration(declaration)) return declaration

  return ts.isVariableDeclaration(declaration) &&
    isConst(declaration) &&
    declaration.initializer !== undefined
    ? resolveConstant(declaration.initializer)
    : node
}

/**
 * The options of a name in the object a node stands for, `{ name: value }`, `{ name }` or
 * `{ name() {} }`, and in the objects it spreads.
 *
 * @param node - An argument of a call, or any expression.
 * @param name - The option's name.
 * @param resolve - What a name stands for; in its own file unless given a wider way.
 */
export const findOptions = (
  node: ts.Node,
  name: string,
  resolve: (named: ts.Node) => ts.Node = resolveConstant,
): Array<ts.ObjectLiteralElementLike> => {
  const object = resolve(node)

  if (!ts.isObjectLiteralExpression(object)) return []

  return object.properties.flatMap((property) => {
    if (ts.isSpreadAssignment(property)) return findOptions(property.expression, name, resolve)

    return ts.isIdentifier(property.name) && property.name.text === name ? [property] : []
  })
}

/**
 * The value an option holds: `value` in `{ name: value }`, what `name` stands for in `{ name }`,
 * and the method itself in `{ name() {} }`.
 *
 * @param option - A property of an object.
 * @param resolve - What a name stands for; in its own file unless given a wider way.
 */
export const getOptionValue = (
  option: ts.Node,
  resolve: (named: ts.Node) => ts.Node = resolveConstant,
): ts.Node => {
  if (ts.isPropertyAssignment(option)) return resolve(option.initializer)

  return ts.isShorthandPropertyAssignment(option) ? resolve(option.name) : option
}
