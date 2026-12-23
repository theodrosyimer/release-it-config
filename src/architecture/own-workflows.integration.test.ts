/**
 * This repository runs the CI and release workflows the setup writes into every project. The setup
 * cannot run here, since it would replace the shared `.release-it.json` with one extending it: these
 * tests hold each workflow to what the setup would write, and write it again with `--update`.
 */
import { resolve } from 'node:path'

import { expect, it } from 'vitest'

import {
  CI_WORKFLOW_PATH,
  CONTRACT_FILE_PATH,
  PACKAGE_JSON_PATH,
  RELEASE_WORKFLOW_PATH,
  VULNERABILITY_FIX_WORKFLOW_PATH,
} from '#/release/contracts/project-layout'
import { parsePackageJson } from '#/release/domain/package-json'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { NodeProject } from '#/release/infrastructure/project/node-project'
import {
  createCiWorkflowTemplateFixture,
  createReleaseWorkflowTemplateFixture,
  createVulnerabilityFixTemplateFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { readTestConfigContract } from '#/release/infrastructure/test-config/read-test-config-contract'
import { listDocuments } from '#/release/slices/set-up-project/checked-documents'
import { CI_WORKFLOW_NAME, createCiWorkflow } from '#/release/slices/set-up-project/ci-workflow'
import {
  getActionPins,
  readProjectWorkflows,
  usePins,
} from '#/release/slices/set-up-project/project-workflows'
import { createReleaseWorkflow } from '#/release/slices/set-up-project/release-workflow'

/** This repository holds no package under docs/, and names its published files. */
const NO_FACTS = { docsHoldPackage: false, publishesEveryFile: false }

const ROOT = resolve(import.meta.dirname, '../..')

it('runs the CI workflow the setup writes', async () => {
  const project = new NodeProject(ROOT)
  const testConfig = await readTestConfigContract(ROOT)

  if (testConfig === undefined) throw new Error('@thyi/test-config is not installed')
  const { fields: packageJson } = parsePackageJson(project.readText(PACKAGE_JSON_PATH) ?? '{}')
  const workflow = createCiWorkflow({
    template: usePins(
      createCiWorkflowTemplateFixture(),
      getActionPins(readProjectWorkflows(project).filter(({ path }) => path === CI_WORKFLOW_PATH)),
    ),
    testConfig,
    scripts: Object.keys(packageJson.scripts ?? {}),
    monorepo: undefined,
    recordsContract: project.readText(CONTRACT_FILE_PATH) !== undefined,
    documents: listDocuments(packageJson, NO_FACTS),
  })

  await expect(new OxfmtFormatter(ROOT).format(CI_WORKFLOW_PATH, workflow)).toMatchFileSnapshot(
    resolve(ROOT, CI_WORKFLOW_PATH),
  )
})

it('fixes its vulnerabilities each day with the workflow the setup writes, from its own source', async () => {
  const workflow = usePins(
    createVulnerabilityFixTemplateFixture(),
    getActionPins(readProjectWorkflows(new NodeProject(ROOT))),
  ).replace('pnpm exec release-it-config', 'node --conditions=@repo/source src/cli.ts')

  await expect(
    new OxfmtFormatter(ROOT).format(VULNERABILITY_FIX_WORKFLOW_PATH, workflow),
  ).toMatchFileSnapshot(resolve(ROOT, VULNERABILITY_FIX_WORKFLOW_PATH))
})

it('releases with the workflow the setup writes, after its own CI workflow', async () => {
  const { fields: packageJson } = parsePackageJson(
    new NodeProject(ROOT).readText(PACKAGE_JSON_PATH) ?? '{}',
  )
  const workflow = createReleaseWorkflow({
    template: createReleaseWorkflowTemplateFixture(),
    target: 'npm',
    ciWorkflowName: CI_WORKFLOW_NAME,
    actionPins: getActionPins(readProjectWorkflows(new NodeProject(ROOT))),
    hasBuildScript: true,
    downloadsCompiledOutput: true,
    isArchived: false,
    isMonorepo: false,
    documents: listDocuments(packageJson, NO_FACTS),
  })

  await expect(
    new OxfmtFormatter(ROOT).format(RELEASE_WORKFLOW_PATH, workflow),
  ).toMatchFileSnapshot(resolve(ROOT, RELEASE_WORKFLOW_PATH))
})
