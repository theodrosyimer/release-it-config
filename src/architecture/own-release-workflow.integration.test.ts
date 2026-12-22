/**
 * This repository releases with the workflow the setup writes into every project. The setup cannot
 * run here, since it would replace the shared `.release-it.json` with one extending it: this test
 * holds the workflow to what the setup would write, and writes it again with `--update`.
 */
import { resolve } from 'node:path'

import { expect, it } from 'vitest'

import { RELEASE_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { NodeProject } from '#/release/infrastructure/project/node-project'
import { createReleaseWorkflowTemplateFixture } from '#/release/infrastructure/project/scratch-project.fixture'
import {
  getActionPins,
  readProjectWorkflows,
} from '#/release/slices/set-up-project/project-workflows'
import { createReleaseWorkflow } from '#/release/slices/set-up-project/release-workflow'

const ROOT = resolve(import.meta.dirname, '../..')

it('releases with the workflow the setup writes, after its own CI workflow', async () => {
  const workflow = createReleaseWorkflow({
    template: createReleaseWorkflowTemplateFixture(),
    target: 'npm',
    ciWorkflowName: 'validate',
    actionPins: getActionPins(readProjectWorkflows(new NodeProject(ROOT))),
    hasBuildScript: true,
    downloadsCompiledOutput: false,
    isMonorepo: false,
  })

  await expect(
    new OxfmtFormatter(ROOT).format(RELEASE_WORKFLOW_PATH, workflow),
  ).toMatchFileSnapshot(resolve(ROOT, RELEASE_WORKFLOW_PATH))
})
