/**
 * The project's type check stays out of the copy (prd.json fitness/setup/workspace): a root
 * tsconfig.json that would read its files, as one with no include does, excludes them. The file is
 * the project's, so its text is kept but for the entry, comments included.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

import * as ts from 'typescript'
import { z } from 'zod'

import { COPY_FOLDER } from '#/setup/copy-functions/copy-functions'

const TSCONFIG = 'tsconfig.json'

const configSchema = z.record(z.string(), z.unknown())

// The files a tsconfig makes tsc read, each from the root
const listFiles = (root: string, text: string): Array<string> =>
  ts
    .parseJsonConfigFileContent(
      configSchema.parse(ts.parseConfigFileTextToJson(TSCONFIG, text).config ?? {}),
      ts.sys,
      root,
    )
    .fileNames.map((path) => relative(root, path))

// The exclude list a tsconfig writes itself; none when it writes none
const findExclude = (config: ts.Expression): ts.ArrayLiteralExpression | undefined =>
  (ts.isObjectLiteralExpression(config) ? [...config.properties] : [])
    .filter(ts.isPropertyAssignment)
    .filter(({ name }) => ts.isStringLiteral(name) && name.text === 'exclude')
    .map(({ initializer }) => initializer)
    .find(ts.isArrayLiteralExpression)

/**
 * Keeps the root tsconfig.json from reading the copy.
 *
 * @param root - The project's root, the copy written.
 * @returns The file, when it was changed.
 */
export const excludeCopy = (root: string): Array<string> => {
  const path = join(root, TSCONFIG)

  if (!existsSync(path)) return []
  const text = readFileSync(path, 'utf8')

  if (!listFiles(root, text).some((file) => file.startsWith(`${COPY_FOLDER}/`))) return []
  const source = ts.parseJsonText(TSCONFIG, text)
  const config = source.statements[0]?.expression

  if (config === undefined) return []
  const exclude = findExclude(config)
  const last = exclude?.elements.at(-1)
  // An exclude the file does not write replaces tsc's own, which leaves node_modules out
  const [at, entry] =
    exclude === undefined
      ? [config.getStart(source) + 1, `\n  "exclude": ["node_modules", "${COPY_FOLDER}"],`]
      : last === undefined
        ? [exclude.getStart(source) + 1, `"${COPY_FOLDER}"`]
        : [last.getEnd(), `, "${COPY_FOLDER}"`]

  writeFileSync(path, text.substring(0, at) + entry + text.substring(at))

  return [TSCONFIG]
}
