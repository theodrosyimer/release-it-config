/** The columns of the Drizzle tables a source declares, by pgTable(…) or a schema's .table(…). */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { getLine } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import { toSnakeCase } from '#/helpers/personal-names/personal-names'
import { resolveConstant } from '#/helpers/resolve-constant/resolve-constant'

/** A column: its name in the database, and the function that builds it. */
export type TableColumn = {
  readonly path: string
  readonly line: number
  readonly name: string
  readonly builder: string
}

const TABLE = /(?:^pgTable|\.table)$/

// The call a column's chain starts with: text('email') in text('email').notNull()
const getBuilder = (node: ts.Node): ts.CallExpression | undefined => {
  if (!ts.isCallExpression(node)) return undefined

  return ts.isPropertyAccessExpression(node.expression)
    ? getBuilder(node.expression.expression)
    : node
}

/** The columns of the tables a source declares. */
export const readTableColumns = ({ path, file }: ParsedSource): Array<TableColumn> =>
  collectNodes(file)
    .filter(ts.isCallExpression)
    .filter(({ expression }) => TABLE.test(expression.getText()))
    .flatMap(({ arguments: [, columns] }) => {
      const declared = columns && resolveConstant(columns)

      return declared !== undefined && ts.isObjectLiteralExpression(declared)
        ? [...declared.properties].filter(ts.isPropertyAssignment)
        : []
    })
    .flatMap((property) => {
      const builder = getBuilder(property.initializer)

      if (builder === undefined) return []
      const [first] = builder.arguments

      return [
        {
          path,
          line: getLine(file, property),
          // A column with no name of its own takes its key's
          name:
            first !== undefined && ts.isStringLiteralLike(first)
              ? first.text
              : toSnakeCase(property.name.getText()),
          builder: builder.expression.getText(),
        },
      ]
    })
