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
 * The folder of a package in the nearest node_modules above a file, up to the project's root.
 *
 * @param root - The project's root.
 * @param path - The file that asks for the package, from the root.
 * @param name - The package's name.
 */
export const findInstalledPackage = (
  root: string,
  path: string,
  name: string,
): string | undefined => {
  const folder = posix.dirname(path)
  const installed = join(root, folder, 'node_modules', name)

  if (existsSync(join(installed, 'package.json'))) return installed

  return folder === '.' ? undefined : findInstalledPackage(root, folder, name)
}

/**
 * The manifest of a package in the nearest node_modules above a file, up to the project's root.
 *
 * @param root - The project's root.
 * @param path - The file that asks for the package, from the root.
 * @param name - The package's name.
 */
export const readInstalledManifest = (root: string, path: string, name: string): unknown => {
  const installed = findInstalledPackage(root, path, name)

  return installed === undefined
    ? undefined
    : parseJson(readFileSync(join(installed, 'package.json'), 'utf8'))
}
