/**
 * What `fitness project check` answers (prd.json fitness/runner/command-line, scoped-run,
 * changed-run and applies-to): the run of the project's functions, with the values its
 * fitness.config.json gives, or the fault that kept it from running.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { listChangedFiles } from '@thyi/affected-files'

import { readCopyRecord } from '#/helpers/copy-record/copy-record'
import { listEntries, readPendingLists } from '#/helpers/pending-lists/pending-lists'
import { readPackages } from '#/helpers/read-package-manifests/read-package-manifests'
import { answerRun } from '#/runner/answer-run/answer-run'
import type { Notice } from '#/runner/check/check'
import type { FitnessAnswer } from '#/runner/command-line/command-line-answer'
import {
  DECISIONS_BY_FUNCTION,
  composeChecks,
  isInstalled,
} from '#/runner/compose-checks/compose-checks'
import { FUNCTION_NAMES } from '#/runner/fitness-config/fitness-config'
import { runOnProject } from '#/runner/open-project/open-project'
import type { OpenedProject, ProjectCall } from '#/runner/open-project/open-project'
import { getGrowthFailures } from '#/runner/pending-growth/pending-growth'
import { findContexts, getBesideNotices } from '#/runner/project-contexts/project-contexts'
import { isJudged, readChangedScope } from '#/runner/read-changed-scope/read-changed-scope'
import { readPendingAlert } from '#/runner/read-pending-alert/read-pending-alert'
import { getReviewNotices, readLastReview } from '#/runner/review-reminder/review-reminder'
import { getPackages, runChecks, sortFailures } from '#/runner/run-checks/run-checks'
import type { ListedByCheck } from '#/runner/run-checks/run-checks'

// The functions' source folder, where each function's decisions file is
const SOURCE_FOLDER = join(import.meta.dirname, '../..')

/** What a call of the check gives. */
export interface ProjectCheckInput extends ProjectCall {
  readonly changed: boolean
  /** The run's date, which the review reminder measures each last review against. */
  readonly today: Temporal.PlainDate
}

const NO_CHANGE_NOTICE: Notice = {
  rule: 'runner/changed-run/no-change',
  path: '.',
  message: 'nothing changed against HEAD: no function ran',
}

const NO_CHANGE_JUDGED_NOTICE: Notice = {
  rule: 'runner/changed-run/no-change-judged',
  path: '.',
  message: "the changes are the setup's copy or third-party alone: no function ran",
}

// The run of an opened project, its third-party folders left out
const checkOpened = async (
  { root, folders, changed, today }: ProjectCheckInput,
  { config, only }: OpenedProject,
): Promise<FitnessAnswer> => {
  // --changed adds the folders the work tree's changes need to the folders --scope names
  const changedFiles = changed ? listChangedFiles(root) : undefined
  const judged = changedFiles?.filter((path) => isJudged(root, path))
  const derived = judged === undefined ? [] : await readChangedScope(root, judged)

  // Every run reads every list, whatever it scopes: an entry added by hand is refused by the next one.
  // A project no setup marked holds no record to read them with
  const lists = readPendingLists(root)
  const marker = readCopyRecord(root)
  const growth =
    marker === undefined
      ? []
      : getGrowthFailures({
          recorded: marker.listed,
          entries: listEntries(lists),
          exists: (path) => existsSync(join(root, path)),
        })

  const all = [...new Set([...folders, ...derived])].toSorted()
  // A run on the changes that has no folder to read reads none, never the whole project
  const scope = all.length === 0 && !changed ? undefined : all
  const names = FUNCTION_NAMES.filter((name) => only === undefined || name === only)
  // Each function runs wherever it applies, read from the packages on every run
  const applicability = { packages: readPackages(root), overrides: config.overrides }
  const checks = composeChecks(config, scope).filter(({ name }) =>
    names.some((asked) => asked === name),
  )
  const getAlert = (matched: ReadonlyArray<ListedByCheck>): Array<Notice> =>
    readPendingAlert({
      root,
      lists,
      functions: names.map((name) => ({
        name,
        applies: checks.some(
          (check) => check.name === name && getPackages(check, applicability)?.length !== 0,
        ),
      })),
      matched,
      scope,
      only,
      changed: changedFiles,
    })

  // A work tree with no change, or none a function judges, has nothing for an edit's run to check
  if (scope?.length === 0)
    return answerRun(
      {
        failures: growth,
        notices: [changedFiles?.length === 0 ? NO_CHANGE_NOTICE : NO_CHANGE_JUDGED_NOTICE],
        passed: growth.length === 0,
      },
      getAlert([]),
    )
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
  const { matched, ...run } = await runChecks(checks, root, scope, applicability)
  const reviews = names
    .filter(isInstalled)
    .map((name) => ({
      name,
      lastReview: readLastReview(join(SOURCE_FOLDER, DECISIONS_BY_FUNCTION[name])),
    }))

  // The reminder's notices join the run's, after them: they fail nothing; a scoped run says so,
  // so no agent takes its pass for the project's verdict
  return answerRun(
    {
      ...run,
      failures: sortFailures([...growth, ...run.failures]),
      passed: run.passed && growth.length === 0,
      notices: [
        ...outsideDeclared,
        ...getBesideNotices(findContexts(applicability.packages)),
        ...run.notices,
        ...getReviewNotices(reviews, today),
      ],
      ...((scope !== undefined || only !== undefined) && {
        scope: {
          ...(scope !== undefined && { folders: scope }),
          ...(only !== undefined && { function: only }),
        },
      }),
    },
    getAlert(matched ?? []),
  )
}

/**
 * Runs a project's functions, the project's files listed once for all of them.
 *
 * @param input - What the call gave.
 */
export const checkProject = async (input: ProjectCheckInput): Promise<FitnessAnswer> =>
  runOnProject(input, async (project) => checkOpened(input, project))
