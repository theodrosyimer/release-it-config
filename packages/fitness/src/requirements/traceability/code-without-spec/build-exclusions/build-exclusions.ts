/**
 * The files a production build leaves out by name: those its tsconfig.build.json includes and then
 * excludes, such as development's entry, which ships nothing (code-architecture, BACKEND APP RULES).
 */
import { posix } from 'node:path'

import * as ts from 'typescript'
import { z } from 'zod'

const buildSchema = z.object({
  include: z.array(z.string()).default([]),
  exclude: z.array(z.string()).default([]),
})

// A pattern of a tsconfig.json as a regular expression: ** any folders, * and ? inside one name, and a
// folder's own name everything under it
const toRegExp = (pattern: string): RegExp => {
  const source = pattern
    .replace(/^\.\//, '')
    .replace(/\/$/, '')
    .split('/')
    .map((segment) =>
      segment === '**'
        ? '**'
        : segment
            .replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`)
            .replaceAll('*', '[^/]*')
            .replaceAll('?', '[^/]'),
    )
    .join('/')
    .replaceAll('**/', '(?:.*/)?')
    .replace(/\/\*\*$/, '/.*')

  return new RegExp(`^${source}(?:/|$)`)
}

const matchesAny = (patterns: ReadonlyArray<RegExp>, path: string): boolean =>
  patterns.some((pattern) => pattern.test(path))

/**
 * Whether a production build of the project includes a file's folder and excludes the file.
 *
 * @param files - The project's files, their tsconfig.build.json among them.
 */
export const createIsLeftOut = (
  files: ReadonlyArray<{ readonly path: string; readonly text: string }>,
): ((path: string) => boolean) => {
  const builds = files
    .filter(({ path }) => posix.basename(path) === 'tsconfig.build.json')
    .map(({ path, text }) => {
      // A tsconfig may hold comments, which JSON.parse refuses
      const { include, exclude } = buildSchema.parse(
        ts.parseConfigFileTextToJson(path, text).config,
      )

      return {
        folder: path.substring(0, path.length - 'tsconfig.build.json'.length),
        included: include.map(toRegExp),
        excluded: exclude.map(toRegExp),
      }
    })

  return (path) =>
    builds.some(({ folder, included, excluded }) => {
      if (!path.startsWith(folder)) return false
      const inside = path.substring(folder.length)

      return matchesAny(included, inside) && matchesAny(excluded, inside)
    })
}
