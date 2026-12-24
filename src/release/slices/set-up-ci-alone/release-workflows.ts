/**
 * The workflows that release the project: `release.yml`, where the setup writes mine, and any other
 * whose steps run a command that makes a release, whatever its name.
 */
import { parse } from 'yaml'
import { z } from 'zod'

import { RELEASE_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import type { ProjectWorkflow } from '#/release/shared/project-workflows'
import { makesRelease } from '#/release/slices/set-up-ci-alone/release-command'
import { splitCommands } from '#/release/slices/set-up-ci-alone/shell-commands'

/** The commands a workflow's steps run; none for a text that is no workflow GitHub would run. */
const stepsSchema = z.looseObject({
  jobs: z.record(
    z.string(),
    z.looseObject({ steps: z.array(z.looseObject({ run: z.string().optional() })).default([]) }),
  ),
})

const listRuns = (text: string): Array<string> =>
  Object.values(stepsSchema.safeParse(parse(text)).data?.jobs ?? {}).flatMap(({ steps }) =>
    steps.flatMap(({ run }) => (run === undefined ? [] : [run])),
  )

export const listReleaseWorkflows = (workflows: ReadonlyArray<ProjectWorkflow>): Array<string> =>
  workflows
    .filter(
      ({ path, text }) =>
        path === RELEASE_WORKFLOW_PATH || listRuns(text).flatMap(splitCommands).some(makesRelease),
    )
    .map(({ path }) => path)
