/**
 * What `fitness project check` answers (prd.json fitness/runner/command-line, scoped-run,
 * changed-run and applies-to): the run of the project's functions, with the values its
 * fitness.config.json gives, or the fault that kept it from running.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { listChangedFiles, listImporters } from '@thyi/affected-files'
import { getFailureLine, getNoticeLine } from '@thyi/command-line'
import { z } from 'zod'

import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import {
  readPackageManifests,
  readPackages,
} from '#/helpers/read-package-manifests/read-package-manifests'
import { readWorkspacePackages } from '#/helpers/read-workspace-packages/read-workspace-packages'
import type { Notice, PackageManifest } from '#/runner/check/check'
import type { FitnessAnswer } from '#/runner/command-line/command-line-answer'
import { FAULTS } from '#/runner/command-line/command-line-definition'
import {
  DECISIONS_BY_FUNCTION,
  composeChecks,
  isInstalled,
} from '#/runner/compose-checks/compose-checks'
import type { ConfigurationIssue } from '#/runner/configuration-failures/configuration-failures'
import { getConfigurationFailures } from '#/runner/configuration-failures/configuration-failures'
import { deriveScope } from '#/runner/derive-scope/derive-scope'
import {
  CONFIGURATION_PATH,
  FUNCTION_NAMES,
  fitnessConfigSchema,
  getPendingListPath,
} from '#/runner/fitness-config/fitness-config'
import { readPendingList } from '#/runner/read-pending-list/read-pending-list'
import { getReviewNotices, readLastReview } from '#/runner/review-reminder/review-reminder'
import { runChecks } from '#/runner/run-checks/run-checks'
import type { RunResult } from '#/runner/run-checks/run-checks'

// The functions' source folder, where each function's decisions file is
const SOURCE_FOLDER = join(import.meta.dirname, '../..')

/** What a call of the check gives. */
export type ProjectCheckInput = {
  readonly root: string
  /** The folders --scope names, each from the root; none for the whole project. */
  readonly folders: ReadonlyArray<string>
  /** The one function --function names. */
  readonly named: string | undefined
  readonly changed: boolean
  /** The run's date, which the review reminder measures each last review against. */
  readonly today: Temporal.PlainDate
}

// The packages the configuration's overrides name, each as written, whatever else they break
const overridesSchema = z.object({ overrides: z.array(z.object({ package: z.unknown() })) })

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

type Scope = NonNullable<RunResult['scope']>

// What a scoped run left unchecked, and the run that gives the verdict
const getScopeText = ({ folders, function: only }: Scope): string => {
  const names = [...(folders ?? []), only].filter((value) => value !== undefined).join(' ')
  const unchecked = folders === undefined ? '' : ': what depends on these folders was not checked'

  return `${names}: a scoped run is not the verdict${unchecked}; run fitness project check without --scope, --changed and --function before committing`
}

// A run that fails answers an error, which holds no scope: a notice says what a scoped one read
const getScopeNotices = (scope: Scope | undefined): Array<Notice> =>
  scope === undefined
    ? []
    : [{ rule: 'runner/scoped-run/not-the-verdict', path: '.', message: getScopeText(scope) }]

// The text for a person of a run that passes: in a scoped run, that it is not the verdict; then
// each notice, then each failure, a relevant function's, one line each
const toText = ({ failures, notices, scope }: RunResult): Array<string> => [
  ...(scope === undefined ? [] : [`scope: ${getScopeText(scope)}`]),
  ...notices.map(getNoticeLine),
  ...failures.map(getFailureLine),
]

// A run as the command answers it: its result when it passes, an error holding its failures if not
const answerRun = (result: RunResult): FitnessAnswer => {
  if (result.passed) return { _tag: 'Done', value: result, text: toText(result) }
  const { failures, notices, scope } = result

  return {
    _tag: 'Refused',
    fault: {
      code: 'fitness-broken',
      problem: `the run does not pass, its failures: ${failures.length}`,
      fix: 'do the fix of each failure, or what its see says',
      failures,
      notices: [...getScopeNotices(scope), ...notices],
    },
  }
}

// Each context of the homes: a folder of a home, the folders every context shares aside
const listContexts = (root: string, homes: ReadonlyArray<string>): Array<string> =>
  homes.flatMap((home) =>
    existsSync(join(root, home))
      ? readdirSync(join(root, home), { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && !['core', 'shared'].includes(entry.name))
          .map((entry) => `${home}/${entry.name}`)
      : [],
  )

const WORKSPACE_ARCHITECTURE = 'maintainability/modularity/workspace-architecture'

// The files the project's workspace architecture list holds for a reach into another context
const readPendingReaches = async (root: string): Promise<Array<string>> => {
  // A project with no workspace member holds no context to reach into
  if (!isInstalled(WORKSPACE_ARCHITECTURE)) return []
  const { WORKSPACE_ARCHITECTURE_RULES } =
    await import('#/maintainability/modularity/workspace-architecture/workspace-architecture/workspace-architecture')

  return readPendingList(
    root,
    getPendingListPath(WORKSPACE_ARCHITECTURE),
    WORKSPACE_ARCHITECTURE,
    WORKSPACE_ARCHITECTURE_RULES,
  )
    .entries.filter(
      ({ rule }) =>
        rule === 'maintainability/modularity/workspace-architecture/reach-into-another-context',
    )
    .map(({ path }) => path)
}

/**
 * Runs a project's functions.
 *
 * @param input - What the call gave.
 */
export const checkProject = async ({
  root,
  folders,
  named,
  changed,
  today,
}: ProjectCheckInput): Promise<FitnessAnswer> => {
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
    ...(parsed.success ? [] : parsed.error.issues),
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
  const config = parsed.data
  // --changed adds the folders the work tree's changes need to the folders --scope names
  const derived = changed
    ? deriveScope({
        changed: listChangedFiles(root),
        contextHomes: config.contextHomes,
        contexts: listContexts(root, config.contextHomes),
        packages: readWorkspacePackages(root).map(({ path }) => path),
        compositionRoot: config.compositionRoot,
        pendingReaches: await readPendingReaches(root),
        findImporters: (targets) => listImporters(root, targets),
      })
    : []

  // A work tree with no change has nothing for an edit's run to check
  if (changed && derived.length === 0 && folders.length === 0)
    return answerRun({
      failures: [],
      notices: [
        {
          rule: 'runner/changed-run/no-change',
          path: '.',
          message: 'nothing changed against HEAD: no function ran',
        },
      ],
      passed: true,
    })
  const all = [...new Set([...folders, ...derived])].toSorted()
  const scope = all.length === 0 ? undefined : all
  // A change outside the folders --scope declares, a round's, joins the run and says so
  const outsideDeclared =
    folders.length === 0
      ? []
      : derived
          .filter((folder) => !folders.includes(folder))
          .map((path) => ({
            rule: 'runner/changed-run/outside-declared-scope',
            path,
            message: 'its change lies outside the declared scope',
          }))
  const isRun = (name: string): boolean => only === undefined || name === only
  const run = await runChecks(
    composeChecks(config, scope).filter(({ name }) => isRun(name)),
    root,
    scope,
    // Each function runs wherever it applies, read from the packages on every run
    { packages: readPackages(root), overrides: config.overrides },
  )
  const reviews = FUNCTION_NAMES.filter((name) => isRun(name) && isInstalled(name)).map((name) => ({
    name,
    lastReview: readLastReview(join(SOURCE_FOLDER, DECISIONS_BY_FUNCTION[name])),
  }))

  // The reminder's notices join the run's, after them: they fail nothing; a scoped run says so,
  // so no agent takes its pass for the project's verdict
  return answerRun({
    ...run,
    notices: [...outsideDeclared, ...run.notices, ...getReviewNotices(reviews, today)],
    ...((scope !== undefined || only !== undefined) && {
      scope: {
        ...(scope !== undefined && { folders: scope }),
        ...(only !== undefined && { function: only }),
      },
    }),
  })
}
