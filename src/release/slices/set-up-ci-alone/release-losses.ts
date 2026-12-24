/**
 * What a project's release holds that the setup did not write, and a run that ends it would lose:
 * each part is refused until it is allowed. What the setup wrote is never one of them, but for the
 * workflows that release the project, whose removal is what stops the releases.
 */
import { z } from 'zod'

import { COMMAND_LINE } from '#/release/contracts/command-line'
import {
  OTHER_RELEASE_CONFIGURATION_PATHS,
  PACKAGE_JSON_PATH,
  RELEASE_CONFIGURATION_PATH,
} from '#/release/contracts/project-layout'
import type { PackageJson } from '#/release/domain/package-json'
import type { ProjectPort } from '#/release/domain/project.port'
import {
  extendsSharedConfiguration,
  isHookWrittenBySetup,
} from '#/release/shared/written-release-configuration'
import { isReleased } from '#/release/slices/set-up-ci-alone/ended-release'
import type { Loss } from '#/release/slices/set-up-ci-alone/set-up-ci-alone.errors'

/** The settings the setup writes in `.release-it.json`, its hooks read one by one. */
const WRITTEN_SETTINGS = ['$schema', 'extends', 'hooks']

const releaseConfigurationSchema = z.looseObject({
  hooks: z.record(z.string(), z.union([z.string(), z.array(z.string())])).default({}),
})

/** A place in a JSON file, as a JSON Pointer from the file's path (RFC 6901). */
const pointTo = (path: string, ...keys: ReadonlyArray<string | number>): string =>
  `${path}#${keys.map((key) => `/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('')}`

/** What of `.release-it.json` the setup did not write: the whole file when it is not the setup's. */
const listOwnConfiguration = (text: string | undefined): Array<string> => {
  if (text === undefined) return []

  if (!extendsSharedConfiguration(text)) return [RELEASE_CONFIGURATION_PATH]
  const { hooks, ...settings } = releaseConfigurationSchema.parse(JSON.parse(text))

  return [
    ...Object.keys(settings)
      .filter((name) => !WRITTEN_SETTINGS.includes(name))
      .map((name) => pointTo(RELEASE_CONFIGURATION_PATH, name)),
    ...Object.entries(hooks).flatMap(([name, commands]) => {
      if (typeof commands === 'string')
        return isHookWrittenBySetup(commands)
          ? []
          : [pointTo(RELEASE_CONFIGURATION_PATH, 'hooks', name)]

      return commands.flatMap((command, index) =>
        isHookWrittenBySetup(command)
          ? []
          : [pointTo(RELEASE_CONFIGURATION_PATH, 'hooks', name, index)],
      )
    }),
  ]
}

/** The first-publish script the setup writes, and the ones its versions before 6 wrote. */
const FIRST_PUBLISH_BY_SETUP = /^release-it-config (?:package )?publish(?: --text)?$/

/** Each release script whose command is not the setup's. */
const listOwnScripts = (scripts: PackageJson['scripts'] = {}): Array<string> =>
  Object.entries(COMMAND_LINE.packageScripts).flatMap(([name, { command }]) =>
    scripts[name] === undefined ||
    scripts[name] === command ||
    FIRST_PUBLISH_BY_SETUP.test(scripts[name])
      ? []
      : [pointTo(PACKAGE_JSON_PATH, 'scripts', name)],
  )

/** Nothing for a project that is not released: its release scripts are then no release of the setup's. */
export const findReleaseLosses = (
  project: ProjectPort,
  packageJson: PackageJson,
  releaseWorkflows: ReadonlyArray<string>,
): Array<Loss> => {
  const holds = (path: string): boolean => project.readText(path) !== undefined
  const configurations = [
    ...listOwnConfiguration(project.readText(RELEASE_CONFIGURATION_PATH)),
    ...OTHER_RELEASE_CONFIGURATION_PATHS.filter(holds),
    ...(packageJson['release-it'] === undefined ? [] : [pointTo(PACKAGE_JSON_PATH, 'release-it')]),
  ]

  return [
    ...releaseWorkflows.map((path) => ({
      path,
      reason: 'this workflow releases the project, which --ci-only stops',
    })),
    ...[
      ...configurations,
      ...(isReleased(project, packageJson, releaseWorkflows)
        ? listOwnScripts(packageJson.scripts)
        : []),
    ].map((path) => ({
      path,
      reason: 'the project wrote this for its release, which --ci-only stops',
    })),
  ]
}
