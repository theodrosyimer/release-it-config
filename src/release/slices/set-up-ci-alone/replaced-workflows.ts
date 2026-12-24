/**
 * The project's own workflows mine would take the place of, and why: its CI, since both would check
 * each commit, and whatever it holds where my daily vulnerability fix goes. What the setup wrote is
 * never one of them.
 */
import { isWrittenBySetup } from '#/release/shared/ci-workflow'
import type { ProjectWorkflow } from '#/release/shared/project-workflows'
import { takesVulnerabilityFixPlace } from '#/release/shared/vulnerability-fix-workflow'
import type { Loss } from '#/release/slices/set-up-ci-alone/set-up-ci-alone.errors'

const getReason = (workflow: ProjectWorkflow): string | undefined => {
  if (takesVulnerabilityFixPlace(workflow))
    return 'the project wrote its own workflow, where my daily vulnerability fix goes'

  return workflow.isCi && !isWrittenBySetup(workflow.text)
    ? 'the project wrote its own CI workflow, which mine would replace'
    : undefined
}

export const findReplacedWorkflows = (workflows: ReadonlyArray<ProjectWorkflow>): Array<Loss> =>
  workflows.flatMap((workflow) => {
    const reason = getReason(workflow)

    return reason === undefined ? [] : [{ path: workflow.path, reason }]
  })
