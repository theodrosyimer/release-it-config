/**
 * The setup (prd.json fitness/setup/set-up-project): run from this checkout at a project's root,
 * it writes everything the project runs the functions with — the copy of the functions, its place
 * in the workspace, the configuration once, the pending lists, the skill, the hooks and the
 * withSession helper — so no project writes or edits its own copy.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { COPY_MARKER } from '#/helpers/copy-marker/copy-marker'
import { COPY_FOLDER, readCopyRecord } from '#/helpers/copy-record/copy-record'
import { leaveFoldersOut } from '#/helpers/left-out-folders/left-out-folders'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type { FitnessFault } from '#/runner/command-line/command-line-answer'
import { FAULTS } from '#/runner/command-line/command-line-definition'
import { getConfigurationFailures } from '#/runner/configuration-failures/configuration-failures'
import { CONFIGURATION_PATH, fitnessConfigSchema } from '#/runner/fitness-config/fitness-config'
import type { FitnessConfig } from '#/runner/fitness-config/fitness-config'
import { getThirdPartyFolders } from '#/runner/third-party-folders/third-party-folders'
import { chooseFunctions } from '#/setup/choose-functions/choose-functions'
import {
  FITNESS_ROOT,
  composeCopy,
  holdsCopy,
  writeCopy,
} from '#/setup/copy-functions/copy-functions'
import { deriveConfiguration } from '#/setup/derive-configuration/derive-configuration'
import {
  dropRetiredKeys,
  dropRetiredRules,
  withoutRetiredKeys,
} from '#/setup/drop-retired/drop-retired'
import { excludeCopy } from '#/setup/exclude-copy/exclude-copy'
import { joinWorkspace } from '#/setup/join-workspace/join-workspace'
import { movePendingLists } from '#/setup/move-pending-lists/move-pending-lists'
import { readPrdSkillVersion } from '#/setup/read-prd-skill-version/read-prd-skill-version'
import { recordCopy } from '#/setup/record-copy/record-copy'
import { runEarlierFunction } from '#/setup/run-earlier-function/run-earlier-function'
import {
  SETTINGS_PATH,
  SKILL_FOLDER,
  writeAgentFiles,
} from '#/setup/write-agent-files/write-agent-files'
import { writePendingLists } from '#/setup/write-pending-lists/write-pending-lists'
import {
  listOwnSessionFiles,
  writeWithSession,
} from '#/setup/write-with-session/write-with-session'

/** Why a setup run stopped before writing anything. */
export type SetUpError = FitnessFault<
  | 'destructive-action'
  | 'configuration-file-missing'
  | 'configuration-invalid'
  | 'dependencies-missing'
>

/** What a setup run answers: the paths it wrote and the commands to run next, in their order, or why it stopped. */
export type SetUpAnswer =
  | { readonly written: ReadonlyArray<string>; readonly next: ReadonlyArray<string> }
  | { readonly error: SetUpError }

// The configuration a run works with: the project's own, which it owns; the file's when one is
// given; else what the project's packages say; or why it cannot be read
type ConfigurationRead =
  | { readonly error: SetUpError }
  | { readonly config: FitnessConfig; readonly isOwn: boolean }

const parseConfiguration = (input: unknown, path: string, isOwn: boolean): ConfigurationRead => {
  const parsed = fitnessConfigSchema.safeParse(input)

  if (parsed.success) return { config: parsed.data, isOwn }

  return {
    error: {
      code: 'configuration-invalid',
      problem: isOwn
        ? `${path} breaks its schema`
        : `${path} breaks the schema of ${CONFIGURATION_PATH}`,
      fix: FAULTS['configuration-invalid'].fix,
      paths: [path],
      failures: getConfigurationFailures(path, parsed.error.issues),
    },
  }
}

const readConfiguration = (root: string, configFile: string | undefined): ConfigurationRead => {
  const own = join(root, CONFIGURATION_PATH)

  // A key an earlier fitness read is the setup's to remove, never the project's fault
  if (existsSync(own))
    return parseConfiguration(
      withoutRetiredKeys(parseJson(readFileSync(own, 'utf8'))),
      CONFIGURATION_PATH,
      true,
    )

  if (configFile === undefined) return { config: deriveConfiguration(root), isOwn: false }

  if (!existsSync(configFile))
    return {
      error: {
        code: 'configuration-file-missing',
        problem: `${configFile} does not exist`,
        fix: FAULTS['configuration-file-missing'].fix,
        paths: [configFile],
      },
    }

  return parseConfiguration(parseJson(readFileSync(configFile, 'utf8')), configFile, false)
}

// What the project holds where the setup writes, and no setup wrote: the copy's folder and the
// skill's of a project that holds no marked copy, and the session files without the setup's header
const listOwnPaths = (root: string): Array<string> => {
  const folders = existsSync(join(root, COPY_FOLDER, COPY_MARKER))
    ? []
    : [COPY_FOLDER, SKILL_FOLDER].filter((path) => existsSync(join(root, path)))

  return [...folders, ...listOwnSessionFiles(root)]
}

// A word as a shell reads it back
const quoteWord = (word: string): string =>
  /^[\w./@:=-]+$/.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`

// The refusal of a run that would replace what no setup wrote; its fix is the whole command, the
// paths allowed already among them, so it runs as written
const refuseReplacing = (
  root: string,
  configFile: string | undefined,
  own: ReadonlyArray<string>,
  refused: ReadonlyArray<string>,
): SetUpError => ({
  code: 'destructive-action',
  problem: `the setup would replace ${refused.join(' and ')}, which it did not write`,
  fix: [
    'node',
    join(FITNESS_ROOT, 'src/runner/command-line/command-line.cli.ts'),
    ...['project', 'setup', '--root', root],
    ...(configFile === undefined ? [] : ['--config', configFile]),
    ...own.flatMap((path) => ['--allow-destructive', path]),
  ]
    .map(quoteWord)
    .join(' '),
  paths: refused,
})

/**
 * Sets a project up. A refusal is whole: nothing is written.
 *
 * @param root - The project's root, a pnpm workspace or a single package.
 * @param configFile - A JSON file of the project's configuration, for a project that holds none.
 * @param allowed - The paths the owner lets the setup replace, each as a refusal named it.
 * @param home - The home folder of the machine's user, which holds the prd skill.
 */
export const setUpProject = async (
  root: string,
  configFile?: string,
  allowed: ReadonlyArray<string> = [],
  home: string = homedir(),
): Promise<SetUpAnswer> => {
  const read = readConfiguration(root, configFile)

  if ('error' in read) return read
  const { config, isOwn } = read
  const own = listOwnPaths(root)
  const refused = own.filter((path) => !allowed.includes(path))

  if (refused.length > 0) return { error: refuseReplacing(root, configFile, own, refused) }

  // The pending lists are the functions' run over the project, which reads what pnpm install wrote
  if (!existsSync(join(root, 'node_modules')))
    return {
      error: {
        code: 'dependencies-missing',
        problem: 'the root holds no node_modules',
        fix: FAULTS['dependencies-missing'].fix,
        paths: ['node_modules'],
      },
    }

  joinWorkspace(root)
  movePendingLists(root)
  dropRetiredRules(root)
  const helpers = writeWithSession(root)
  // Read once the setup's files are in the project's code, as the next run reads it
  const functions = chooseFunctions(root, config)
  const copy = composeCopy(root, functions)
  // The marker says what the copy this one replaces was set up from
  const earlier = readCopyRecord(root)
  const prdSkill = readPrdSkillVersion(home) ?? earlier?.prdSkill
  // The earlier functions read the configuration and the copy they were set up with, so both are
  // replaced once the lists are written; the same functions would report the same failures
  const isReplaced = earlier !== undefined && !holdsCopy(root, copy)
  // The lists hold what a check finds, and a check leaves the third-party folders out
  const listed = await leaveFoldersOut(root, getThirdPartyFolders(config), async () =>
    writePendingLists(
      root,
      config,
      functions,
      {
        run: (name) => (isReplaced ? runEarlierFunction(root, name) : undefined),
        isSkillNew: prdSkill !== earlier?.prdSkill,
      },
      home,
    ),
  )

  dropRetiredKeys(root)

  if (!isOwn) writeFileSync(join(root, CONFIGURATION_PATH), `${JSON.stringify(config, null, 2)}\n`)

  writeCopy(root, copy)
  const excluded = excludeCopy(root)
  recordCopy(
    root,
    { version: copy.version, ...(prdSkill !== undefined && { prdSkill }) },
    earlier?.listed,
    listed,
  )
  writeAgentFiles(root)

  return {
    written: [
      COPY_FOLDER,
      'package.json',
      'pnpm-workspace.yaml',
      ...(isOwn ? [] : [CONFIGURATION_PATH]),
      '.fitness/pending',
      SKILL_FOLDER,
      SETTINGS_PATH,
      ...excluded,
      ...helpers,
    ],
    // The install links the copy; the format brings what the setup wrote to the project's style
    next: ['pnpm install', 'pnpm format'],
  }
}
