/**
 * The project's own workflows mine would take the place of, and why: its CI, since both would check
 * each commit, and whatever it holds where my daily vulnerability fix goes. What the setup wrote is
 * never one of them.
 */
import { isDeepStrictEqual } from 'node:util'

import { parse } from 'yaml'

import { VULNERABILITY_FIX_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import { isWrittenBySetup } from '#/release/shared/ci-workflow'
import type { ProjectWorkflow } from '#/release/shared/project-workflows'
import type { Loss } from '#/release/slices/set-up-ci-alone/set-up-ci-alone.errors'

/** What a workflow does, its action digests left out: Renovate updates those in the project. */
const readSteps = (text: string): unknown =>
  parse(text.replaceAll(/(uses:\s*[\w./-]+)@[0-9a-f]{40}/g, '$1'))

const getReason = (
  { path, isCi, text }: ProjectWorkflow,
  vulnerabilityFixTemplate: string,
): string | undefined => {
  if (path === VULNERABILITY_FIX_WORKFLOW_PATH)
    return isDeepStrictEqual(readSteps(text), readSteps(vulnerabilityFixTemplate))
      ? undefined
      : 'the project wrote its own workflow, where my daily vulnerability fix goes'

  return isCi && !isWrittenBySetup(text)
    ? 'the project wrote its own CI workflow, which mine would replace'
    : undefined
}

export const findReplacedWorkflows = (
  workflows: ReadonlyArray<ProjectWorkflow>,
  vulnerabilityFixTemplate: string,
): Array<Loss> =>
  workflows.flatMap((workflow) => {
    const reason = getReason(workflow, vulnerabilityFixTemplate)

    return reason === undefined ? [] : [{ path: workflow.path, reason }]
  })
