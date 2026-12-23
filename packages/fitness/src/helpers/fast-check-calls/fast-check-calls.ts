/** The calls of fast-check and of its Vitest connector, read by the functions that judge a property. */
import * as ts from 'typescript'

import { FAST_CHECK_MODULES, getFastCheckNames } from '#/helpers/fast-check-names/fast-check-names'
import { findImport } from '#/helpers/find-import/find-import'

/**
 * Whether a call is one of the functions given of fast-check: `fc.property(…)`, or `property(…)`
 * imported by name, whatever name the file gives it.
 *
 * @param call - A call of a parsed source.
 * @param functions - The functions' own names.
 */
export const isFastCheckCall = (
  { expression }: ts.CallExpression,
  functions: ReadonlyArray<string>,
): boolean => {
  const file = expression.getSourceFile()

  if (ts.isPropertyAccessExpression(expression))
    return (
      functions.includes(expression.name.text) &&
      ts.isIdentifier(expression.expression) &&
      getFastCheckNames(file).includes(expression.expression.text)
    )
  const imported = ts.isIdentifier(expression) ? findImport(file, expression.text) : undefined

  return (
    imported !== undefined &&
    functions.includes(imported.name) &&
    FAST_CHECK_MODULES.includes(imported.module)
  )
}

// The name a chain of members starts from: it in it.only.prop
const getRoot = (expression: ts.Expression): ts.Expression =>
  ts.isPropertyAccessExpression(expression) ? getRoot(expression.expression) : expression

/**
 * Whether a call gives a property its arbitraries through the connector: `it.prop([…])`,
 * `test.only.prop([…])`, `it` or `test` imported from fast-check's connector.
 *
 * @param call - A call of a parsed source.
 */
export const isConnectorProperty = ({ expression }: ts.CallExpression): boolean => {
  if (!ts.isPropertyAccessExpression(expression) || expression.name.text !== 'prop') return false
  const root = getRoot(expression)
  const imported = ts.isIdentifier(root)
    ? findImport(expression.getSourceFile(), root.text)
    : undefined

  return imported !== undefined && FAST_CHECK_MODULES.includes(imported.module)
}
