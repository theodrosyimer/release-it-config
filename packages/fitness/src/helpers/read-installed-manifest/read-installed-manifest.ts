/** An installed package's package.json, found as Node finds the package from a file. */
import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

import { parseJson } from '#/helpers/parse-json/parse-json'

/**
 * Reads an installed package's package.json.
 *
 * @param path - The file that asks for the package, from the project's root.
 * @param name - The package's name.
 * @returns Its manifest, or undefined when the package is not installed.
 */
export type ReadInstalledManifest = (path: string, name: string) => unknown

/**
 * The manifest of a package in the nearest node_modules above a file, up to the project's root.
 *
 * @param root - The project's root.
 * @param path - The file that asks for the package, from the root.
 * @param name - The package's name.
 */
export const readInstalledManifest = (root: string, path: string, name: string): unknown => {
  const folder = posix.dirname(path)
  const manifest = join(root, folder, 'node_modules', name, 'package.json')

  if (existsSync(manifest)) return parseJson(readFileSync(manifest, 'utf8'))

  return folder === '.' ? undefined : readInstalledManifest(root, folder, name)
}
