/** The SQL a TypeScript source writes: a template tagged sql, and the text sql.raw is given. */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { getLine } from '#/helpers/parse-source/parse-source'
import type { ReadText } from '#/helpers/read-texts/read-texts'

// The node that holds SQL: the template of a tag, or the argument of sql.raw
const getSql = (node: ts.Node): ts.Node | undefined => {
  if (ts.isTaggedTemplateExpression(node))
    return node.tag.getText() === 'sql' ? node.template : undefined

  return ts.isCallExpression(node) && node.expression.getText() === 'sql.raw'
    ? node.arguments[0]
    : undefined
}

/**
 * The SQL texts of a source, each with the line it starts on.
 *
 * @param path - The source's path.
 * @param file - The source, parsed.
 */
export const findSqlTexts = (path: string, file: ts.SourceFile): Array<ReadText> =>
  collectNodes(file).flatMap((node) => {
    const sql = getSql(node)

    return sql === undefined
      ? []
      : [{ path, text: sql.getText().slice(1, -1), startLine: getLine(file, sql) }]
  })
