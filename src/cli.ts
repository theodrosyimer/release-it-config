#!/usr/bin/env node
/**
 * The command line, run at the project's root: the folder it runs in is the project. Its command,
 * its options, its output and its exit codes are `COMMAND_LINE` (`release/contracts/command-line.ts`),
 * which the contract records: written once, there. It reads its words with `@thyi/contract`'s
 * `readCommandWords`, from that same definition. The versions it writes are its own package's:
 * its version, and the release-it and changelog plugin it releases itself with.
 */
import { readFileSync } from 'node:fs'

import { readCommandWords } from '@thyi/contract'
import { z } from 'zod'

import { COMMAND_LINE } from '#/release/contracts/command-line'
import { RELEASE_TARGET_NAMES } from '#/release/contracts/release-targets'
import type { ReleaseVersions } from '#/release/domain/package-json'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { GitCliRepository } from '#/release/infrastructure/git/git-cli-repository'
import { PnpmNpmRegistry } from '#/release/infrastructure/npm/pnpm-npm-registry'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import { NodeProject } from '#/release/infrastructure/project/node-project'
import { readTestConfigContract } from '#/release/infrastructure/test-config/read-test-config-contract'
import { PublishToNpmHandler } from '#/release/slices/publish-to-npm/publish-to-npm.handler'
import {
  type SetUpNpmOutcome,
  SetUpProjectHandler,
} from '#/release/slices/set-up-project/set-up-project.handler'
import { StampSkillsHandler } from '#/release/slices/stamp-skills/stamp-skills.handler'

/** What the command prints, where, and the code it exits with. */
type Outcome = { code: number; lines: Array<string>; stream: 'stdout' | 'stderr' }

/** This package's own files: `src/cli.ts` and `dist/cli.js` both sit one folder below its root. */
const readOwnFile = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const packageManagerSchema = z.string().regex(/^pnpm@\d+\.\d+\.\d+/)

const ownPackageSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  packageManager: packageManagerSchema.optional(),
  devDependencies: z.object({
    'release-it': z.string(),
    '@release-it/conventional-changelog': z.string(),
  }),
})

/**
 * The setup's own pnpm: its package.json's `packageManager`, which `pnpm pack` and `pnpm publish`
 * leave out of the package.json they write (pnpm 12.11.2). The published package carries it in
 * `package-manager.txt`, which the `prepack` script writes from package.json.
 */
const readOwnPackageManager = (fromPackageJson: string | undefined): string =>
  fromPackageJson ?? packageManagerSchema.parse(readOwnFile('package-manager.txt').trim())

const readOwnVersions = (): ReleaseVersions => {
  const ownPackage = ownPackageSchema.parse(JSON.parse(readOwnFile('package.json')))

  return {
    releaseIt: ownPackage.devDependencies['release-it'],
    conventionalChangelog: ownPackage.devDependencies['@release-it/conventional-changelog'],
    sharedConfiguration: ownPackage.version,
    packageManager: readOwnPackageManager(ownPackage.packageManager),
    nodeVersion: readOwnFile('.nvmrc').trim(),
  }
}

const readOwnTemplate = (): string => readOwnFile('templates/npm-registry/pnpm11+/release.yml')

const readOwnCiTemplate = (): string => readOwnFile('templates/npm-registry/pnpm11+-oxc/main.yml')

/** The setup's options as `readCommandWords` gives them, which has refused every other value. */
const setupOptionsSchema = z.object({
  target: z.enum(RELEASE_TARGET_NAMES).optional(),
  after: z.string().optional(),
})

/** What was done on npm, one line, from the command line's words. */
const describeNpm = (npm: SetUpNpmOutcome): string => {
  const words = COMMAND_LINE.npmOutcomes

  if (npm._tag === 'Stopped') return words.Stopped

  if (npm._tag === 'NotInTerminal') return words.NotInTerminal

  if (npm._tag === 'AlreadyOptedIn') return words.AlreadyOptedIn

  if (npm._tag === 'NoGitHubRepository') return words.NoGitHubRepository

  if (npm._tag === 'NoReleaseYet') return `${npm.packages.join(', ')}: ${words.NoReleaseYet}`

  if (npm._tag === 'NotAtRelease')
    return `${npm.packages.join(', ')}, ${npm.tag}: ${words.NotAtRelease}`

  if (npm._tag === 'Failed') return `${npm.step}: ${words.Failed}`
  const packages = npm.packages.join(', ')
  const published =
    npm.published === undefined ? '' : `published ${packages} at ${npm.published}, then `
  const removed =
    npm.removedPlaceholders.length > 0
      ? `, then ${words.RemovedPlaceholder}: ${npm.removedPlaceholders.join(', ')}`
      : ''

  const later =
    npm.notListedYet.length > 0 ? `. ${words.NotListedYet}: ${npm.notListedYet.join(', ')}` : ''

  return `${published}${words.Trusted} (${packages}, ${npm.repository})${removed}${later}`
}

const isInTerminal = (): boolean => process.stdin.isTTY === true && process.stdout.isTTY === true

const runPublish = (root: string): Outcome => {
  const answer = new PublishToNpmHandler(
    new NodeProject(root),
    new GitCliRepository(root),
    new PnpmNpmRegistry(root),
    new PnpmWorkspace(root),
  ).execute({ interactive: isInTerminal() })

  if (answer._tag === 'Refused') return { code: 1, lines: [answer.error.message], stream: 'stderr' }

  return {
    code: answer.npm._tag === 'Failed' ? 3 : 0,
    lines: [`npm: ${describeNpm(answer.npm)}`],
    stream: 'stdout',
  }
}

const runSkillStamp = (root: string, version: string): Outcome => {
  const answer = new StampSkillsHandler(new NodeProject(root)).execute({ version })

  if (answer._tag === 'Refused') return { code: 1, lines: [answer.error.message], stream: 'stderr' }

  return {
    code: 0,
    lines:
      answer.written.length > 0
        ? answer.written.map((path) => `stamped ${path} with ${version}`)
        : [`stamped nothing: every skill is at ${version}`],
    stream: 'stdout',
  }
}

const run = async (): Promise<Outcome> => {
  const given = readCommandWords(COMMAND_LINE, process.argv.slice(2))

  if (given._tag === 'UsageProblem')
    return {
      code: 2,
      lines: [given.problem, `usage: ${given.usage.join(' | ')}`],
      stream: 'stderr',
    }
  const root = process.cwd()

  if (given.command === 'publish') return runPublish(root)

  if (given.command === 'skill stamp') return runSkillStamp(root, String(given.words['version']))
  const { target, after } = setupOptionsSchema.parse(given.options)
  const answer = new SetUpProjectHandler(
    new NodeProject(root),
    new GitCliRepository(root),
    new PnpmNpmRegistry(root),
    new PnpmWorkspace(root),
    new OxfmtFormatter(root),
  ).execute({
    target,
    after,
    template: readOwnTemplate(),
    ciTemplate: readOwnCiTemplate(),
    testConfig: await readTestConfigContract(root),
    versions: readOwnVersions(),
    interactive: isInTerminal(),
  })

  if (answer._tag === 'Refused') return { code: 1, lines: [answer.error.message], stream: 'stderr' }

  const chained = `the release runs after the CI workflow "${answer.chainedAfter}" passes on main`
  const written =
    answer.written.length > 0
      ? answer.written.map((path) => `wrote ${path}`)
      : ['wrote nothing: the project is already set up']
  const kept = answer.keptChecks.map(
    (check) => `kept the project's check before a release: ${check}`,
  )
  const byHand = [
    COMMAND_LINE.byHand.install,
    COMMAND_LINE.byHandForTarget[answer.target],
    COMMAND_LINE.byHand.commit,
  ].map((step) => `- ${step}`)
  const npm = answer.npm === undefined ? [] : [`npm: ${describeNpm(answer.npm)}`]
  const monorepo =
    answer.monorepoPackages.length > 0
      ? [`${COMMAND_LINE.monorepoPublishes}: ${answer.monorepoPackages.join(', ')}`]
      : []

  return {
    code: answer.npm?._tag === 'Failed' ? 3 : 0,
    lines: [
      `release target: ${answer.target}`,
      ...monorepo,
      chained,
      ...written,
      ...kept,
      ...(answer.packageManager === undefined
        ? []
        : [`${COMMAND_LINE.packageManagerMoved}: ${answer.packageManager}`]),
      ...(answer.nodeVersion === undefined
        ? []
        : [`${COMMAND_LINE.nodeVersionWritten}: ${answer.nodeVersion}`]),
      ...npm,
      'What to do by hand:',
      ...byHand,
    ],
    stream: 'stdout',
  }
}

// The exit code is set, never forced with process.exit, so the output is written whole first.
const { code, lines, stream } = await run()
process[stream].write(lines.map((line) => `${line}\n`).join(''))
process.exitCode = code
