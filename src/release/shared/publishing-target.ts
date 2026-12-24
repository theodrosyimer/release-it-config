/** Where the project's release workflow publishes today, which no option of a run says. */
import { RELEASE_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import { GITHUB_PACKAGES_REGISTRY_URL } from '#/release/contracts/release-targets'
import type { ProjectWorkflow } from '#/release/shared/project-workflows'

/**
 * GitHub Packages when the workflow names its registry, npm otherwise; nowhere when it runs neither
 * `pnpm publish` nor, in a monorepo, `pnpm -r publish`.
 */
export const findPublishingTarget = (
  workflows: ReadonlyArray<ProjectWorkflow>,
): 'npm' | 'github-packages' | undefined => {
  const release = workflows.find(
    (workflow) =>
      workflow.path === RELEASE_WORKFLOW_PATH &&
      /^\s*(?:run:\s*)?pnpm (?:-r )?publish\b/m.test(workflow.text),
  )

  if (release === undefined) return undefined

  return release.text.includes(GITHUB_PACKAGES_REGISTRY_URL) ? 'github-packages' : 'npm'
}
