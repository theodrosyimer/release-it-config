/**
 * The paths a source of TypeScript or JavaScript names in its strings, as the program that starts a
 * file or opens a page writes them: one string, the parts join() puts together, or a command's words.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'

// The text a node gives, an expression inside a template left out; none for another expression
const readText = (node: ts.Node): string => {
  if (ts.isStringLiteralLike(node)) return node.text

  return ts.isTemplateExpression(node)
    ? [node.head.text, ...node.templateSpans.map(({ literal }) => literal.text)].join('')
    : ''
}

const isPathCall = (node: ts.Node): node is ts.CallExpression => {
  if (!ts.isCallExpression(node)) return false
  const { expression } = node
  const name = ts.isPropertyAccessExpression(expression) ? expression.name : expression

  return ts.isIdentifier(name) && ['join', 'resolve'].includes(name.text)
}

/**
 * Each path a source names, as it writes it, from no folder in particular.
 *
 * @param path - The source's path.
 * @param text - Its text.
 */
export const listNamedPaths = (path: string, text: string): Array<string> =>
  collectNodes(ts.createSourceFile(path, text, ts.ScriptTarget.Latest))
    .map((node) =>
      isPathCall(node) ? node.arguments.map(readText).filter(Boolean).join('/') : readText(node),
    )
    // A command is its words; a path after an expression starts by the slash that joined them
    .flatMap((written) => written.split(/\s+/))
    .map((word) => word.replace(/^\/+/, ''))
    .filter((word) => /[./]/.test(word))
