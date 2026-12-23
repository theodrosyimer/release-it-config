/** A TypeScript source parsed once, and the line a node of it starts on. */
import * as ts from 'typescript'

/** A parsed source, its path kept. */
export type ParsedSource = { readonly path: string; readonly file: ts.SourceFile }

/** A source parsed with the TypeScript parser, its nodes' parents set. */
export const parseSource = ({
  path,
  text,
}: {
  readonly path: string
  readonly text: string
}): ParsedSource => ({ path, file: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true) })

/** The line a node starts on, the first line 1. */
export const getLine = (file: ts.SourceFile, node: ts.Node): number =>
  file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1
