/**
 * The texts a file holds that a database may be given: a .sql file less its comments, the string
 * and template literals of TypeScript, and the texts of YAML, each with the line it starts on, so a
 * comment is never read as a query.
 */
import * as ts from 'typescript'
import { LineCounter, isScalar, parseDocument, visit } from 'yaml'

/** A text of a file and the line it starts on. */
export type ReadText = { readonly path: string; readonly text: string; readonly startLine: number }

/** Whether a file may hold SQL: a .sql file, a TypeScript source or a YAML file but a lockfile. */
export const holdsSql = (path: string): boolean =>
  /\.(?:sql|tsx?|ya?ml)$/.test(path) && !path.endsWith('pnpm-lock.yaml')

// A .sql file less its comments, each character of one a space so every line stays where it is
const readSql = (text: string): string =>
  text.replaceAll(/--[^\n]*|\/\*[\s\S]*?\*\//g, (comment) => comment.replaceAll(/[^\n]/g, ' '))

// The string and template literals of a source, a template whole: its inner ones are part of it
const readLiterals = (path: string, text: string): Array<ReadText> => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const texts: Array<ReadText> = []

  const collect = (node: ts.Node): void => {
    if (!ts.isStringLiteralLike(node) && !ts.isTemplateExpression(node)) {
      ts.forEachChild(node, collect)

      return
    }
    texts.push({
      path,
      text: node.getText(file).slice(1, -1),
      startLine: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
    })
  }

  collect(file)

  return texts
}

// The texts of a YAML file; a block's own text starts on the line after its | or >
const readScalars = (path: string, text: string): Array<ReadText> => {
  const lineCounter = new LineCounter()
  const texts: Array<ReadText> = []

  visit(parseDocument(text, { lineCounter }), {
    Scalar: (_key, node) => {
      if (!isScalar(node) || typeof node.value !== 'string') return
      const { line } = lineCounter.linePos(node.range?.[0] ?? 0)
      const isBlock = node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED'
      texts.push({ path, text: node.value, startLine: isBlock ? line + 1 : line })
    },
  })

  return texts
}

/** The texts of a file holdsSql accepts. */
export const readTexts = ({
  path,
  text,
}: {
  readonly path: string
  readonly text: string
}): Array<ReadText> => {
  if (path.endsWith('.sql')) return [{ path, text: readSql(text), startLine: 1 }]

  return /\.ya?ml$/.test(path) ? readScalars(path, text) : readLiterals(path, text)
}

// The line of a place in a text
const getLineAt = ({ text, startLine }: ReadText, index: number): number =>
  startLine + text.substring(0, index).split('\n').length - 1

/** The statements of a text, each ended by a semicolon, with the line it starts on. */
export const splitStatements = (read: ReadText): Array<ReadText> =>
  [...read.text.matchAll(/[^;]+/g)].map(({ 0: text, index }) => ({
    path: read.path,
    text,
    startLine: getLineAt(read, index),
  }))

/**
 * What a pattern captures in a text, each with its line.
 *
 * @param read - A text of a file.
 * @param pattern - A global pattern with one capturing group.
 */
export const findMatches = (
  read: ReadText,
  pattern: RegExp,
): Array<{ readonly path: string; readonly line: number; readonly captured: string }> =>
  [...read.text.matchAll(pattern)].map((match) => {
    const { 0: whole, 1: captured = '', index } = match

    return { path: read.path, line: getLineAt(read, index + whole.indexOf(captured)), captured }
  })
