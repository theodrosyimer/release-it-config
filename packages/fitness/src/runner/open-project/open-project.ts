/**
 * What every command that runs the functions reads first (prd.json fitness/runner/command-line,
 * scoped-run and third-party-folders): the function and the folders the call names, and the values of the
 * project's fitness.config.json, or the fault that keeps the command from running.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { leaveFoldersOut } from '#/helpers/left-out-folders/left-out-folders'
import { listFilesOnDisk, listFilesOnce } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import type { PackageManifest } from '#/runner/check/check'
import type { FitnessAnswer } from '#/runner/command-line/command-line-answer'
import { FAULTS } from '#/runner/command-line/command-line-definition'
import type { ConfigurationIssue } from '#/runner/configuration-failures/configuration-failures'
import { getConfigurationFailures } from '#/runner/configuration-failures/configuration-failures'
import {
  CONFIGURATION_PATH,
  FUNCTION_NAMES,
  fitnessConfigSchema,
} from '#/runner/fitness-config/fitness-config'
import type { FitnessConfig, FunctionName } from '#/runner/fitness-config/fitness-config'
import {
  getThirdPartyFolders,
  getThirdPartyIssues,
} from '#/runner/third-party-folders/third-party-folders'

/** What a call names of a project. */
export type ProjectCall = {
  readonly root: string
  /** The folders --scope names, each from the root; none for the whole project. */
  readonly folders: ReadonlyArray<string>
  /** The one function --function names. */
  readonly named: string | undefined
}

/** A project ready to be run: its configuration, and the one function to run, if the call names one. */
export type OpenedProject = {
  readonly _tag: 'Opened'
  readonly config: FitnessConfig
  readonly only: FunctionName | undefined
}

// The packages the configuration's overrides name, each as written, whatever else they break
const overridesSchema = z.object({
  overrides: z.array(z.object({ package: z.unknown() }).catch({ package: undefined })),
})

// One issue per override whose package is a string no member's folder is; the packages are read
// only when the configuration holds an override
const getUnknownPackageIssues = (
  input: unknown,
  readManifests: () => ReadonlyArray<PackageManifest>,
): Array<ConfigurationIssue> => {
  const overrides = overridesSchema.safeParse(input).data?.overrides ?? []

  if (overrides.length === 0) return []

  const folders = readManifests().map(({ path }) => path)

  return overrides.flatMap(({ package: folder }, index) =>
    typeof folder !== 'string' || folders.includes(folder)
      ? []
      : [
          {
            path: ['overrides', index, 'package'],
            message: `${folder} is no package of the project: an override names, from the root, the root or a member pnpm-workspace.yaml lists, one of ${folders.join(', ')}`,
          },
        ],
  )
}

// Opens a project for a call: checks what the call names, then reads the configuration
const openProject = ({
  root,
  folders,
  named,
}: ProjectCall): OpenedProject | Extract<FitnessAnswer, { readonly _tag: 'Refused' }> => {
  // The one function --function runs; every function without it
  const only = FUNCTION_NAMES.find((name) => name === named)

  if (named !== undefined && only === undefined)
    return {
      _tag: 'Refused',
      fault: {
        code: 'unknown-function',
        problem: `${named} is no function`,
        fix: `give --function one of ${FUNCTION_NAMES.join(', ')}`,
      },
    }
  const files = folders.length === 0 ? [] : listFilesOnDisk(root)
  // A scope that holds no file would pass on an empty read (the fitness note, §6.2)
  const empty = folders.find((folder) => !files.some((path) => path.startsWith(`${folder}/`)))

  if (empty !== undefined)
    return {
      _tag: 'Refused',
      fault: {
        code: 'scope-missing',
        problem: `${empty} holds no file of the project`,
        fix: FAULTS['scope-missing'].fix,
        paths: [empty],
      },
    }
  const configFile = join(root, CONFIGURATION_PATH)

  if (!existsSync(configFile))
    return {
      _tag: 'Refused',
      fault: {
        code: 'configuration-missing',
        problem: `the project holds no ${CONFIGURATION_PATH}: the setup writes it`,
        fix: FAULTS['configuration-missing'].fix,
        paths: [CONFIGURATION_PATH],
      },
    }
  const input = parseJson(readFileSync(configFile, 'utf8'))
  const parsed = fitnessConfigSchema.safeParse(input)
  // An override of a package no member is overrides nothing: the schema cannot see the members,
  // which are read only when an override names one
  const issues = [
    ...(parsed.success
      ? getThirdPartyIssues(parsed.data, () => listFilesOnDisk(root))
      : parsed.error.issues),
    ...getUnknownPackageIssues(input, () => readPackageManifests(root)),
  ]

  if (!parsed.success || issues.length > 0)
    return {
      _tag: 'Refused',
      fault: {
        code: 'configuration-invalid',
        problem: `${CONFIGURATION_PATH} breaks its schema`,
        fix: FAULTS['configuration-invalid'].fix,
        paths: [CONFIGURATION_PATH],
        failures: getConfigurationFailures(CONFIGURATION_PATH, issues),
      },
    }

  return { _tag: 'Opened', config: parsed.data, only }
}

/**
 * Runs a command on a project: what it reads of it is listed once, its third-party folders left out.
 *
 * @param call - What the call names.
 * @param run - The command, given the opened project.
 * @returns What the command answers, or the fault that kept the project from being opened.
 */
export const runOnProject = async (
  call: ProjectCall,
  run: (project: OpenedProject) => Promise<FitnessAnswer>,
): Promise<FitnessAnswer> =>
  listFilesOnce(async () => {
    const project = openProject(call)

    if (project._tag === 'Refused') return project

    return leaveFoldersOut(call.root, getThirdPartyFolders(project.config), async () =>
      run(project),
    )
  })
