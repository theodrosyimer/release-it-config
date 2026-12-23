/**
 * What Stryker configurations resolve one setting to, read as Stryker reads it: the default export of
 * each imported module, a parent it spreads applied, never its text.
 */
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

const moduleSchema = z.object({ default: z.record(z.string(), z.unknown()) })

// The configuration a file exports; none for one that cannot be imported
const importConfiguration = async (
  root: string,
  path: string,
): Promise<Readonly<Record<string, unknown>> | undefined> => {
  const url = pathToFileURL(join(root, path)).href

  try {
    // A JSON module takes its import attribute; a JavaScript one takes none
    const module: unknown = path.endsWith('.json')
      ? await import(url, { with: { type: 'json' } })
      : await import(url)

    return moduleSchema.safeParse(module).data?.default
  } catch {
    // stryker-sandbox-removal reports a configuration that cannot be imported
    return undefined
  }
}

/**
 * The value of a setting in each configuration that can be imported, by the configuration's path;
 * undefined for one that leaves it unset.
 *
 * @param root - The project's root.
 * @param paths - The configurations, each from the root.
 * @param setting - The setting's name.
 */
export const readStrykerSetting = async (
  root: string,
  paths: ReadonlyArray<string>,
  setting: string,
): Promise<ReadonlyMap<string, unknown>> => {
  const configurations = await Promise.all(
    paths.map(async (path) => ({ path, configuration: await importConfiguration(root, path) })),
  )

  return new Map(
    configurations.flatMap(({ path, configuration }) =>
      configuration === undefined ? [] : [[path, configuration[setting]] as const],
    ),
  )
}
