#!/usr/bin/env node
/**
 * The command line, run at the project's root: the folder it runs in is the project. Its commands,
 * its options and its faults are `COMMAND_LINE` (`release/contracts/command-line.ts`), which the
 * contract records: written once, there. `@thyi/command-line`'s `answerCommandLine` reads its words from
 * that same definition and prints what each command answers: one line of JSON, or lines for a
 * person with `--text`. The versions it writes are its own package's: its version, and the
 * release-it and changelog plugin it releases itself with.
 */
import { readFileSync } from 'node:fs'

import { type Answer, answerCommandLine } from '@thyi/command-line'
import { z } from 'zod'

import { COMMAND_LINE } from '#/release/contracts/command-line'
import { RELEASE_TARGET_NAMES, type ReleaseTarget } from '#/release/contracts/release-targets'
import type { ReleaseVersions } from '#/release/domain/package-json'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { GitCliRepository } from '#/release/infrastructure/git/git-cli-repository'
import { GitHubCiRunner } from '#/release/infrastructure/github/github-ci-runner'
import { PnpmNpmRegistry } from '#/release/infrastructure/npm/pnpm-npm-registry'
import { PnpmDependencyAudit } from '#/release/infrastructure/pnpm/pnpm-dependency-audit'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import { NodeProject } from '#/release/infrastructure/project/node-project'
import { readTestConfigContract } from '#/release/infrastructure/test-config/read-test-config-contract'
import { FixVulnerabilitiesHandler } from '#/release/slices/fix-vulnerabilities/fix-vulnerabilities.handler'
import { PublishToNpmHandler } from '#/release/slices/publish-to-npm/publish-to-npm.handler'
import {
  SetUpCiAloneHandler,
  type SetUpCiAloneInput,
} from '#/release/slices/set-up-ci-alone/set-up-ci-alone.handler'
import type { PrivateOutcome } from '#/release/slices/set-up-project/private-field'
import {
  type SetUpNpmOutcome,
  SetUpProjectHandler,
} from '#/release/slices/set-up-project/set-up-project.handler'
import { StampSkillsHandler } from '#/release/slices/stamp-skills/stamp-skills.handler'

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

const readOwnVulnerabilityFixTemplate = (): string =>
  readOwnFile('templates/npm-registry/pnpm11+/vulnerability-fix.yml')

const readOwnCiTemplate = (): string => readOwnFile('templates/npm-registry/pnpm11+-oxc/main.yml')

/** The setup's options as `answerCommandLine` gives them, which has refused every other value. */
const setupOptionsSchema = z.object({
  target: z.enum(RELEASE_TARGET_NAMES).optional(),
  after: z.string().optional(),
  private: z.literal(true).optional(),
  'ci-only': z.literal(true).optional(),
  'allow-destructive': z.array(z.string()).default([]),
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

const FAILED_FIX = 'fix what npm says, then run the command again'

/** What was done on npm, as the answer holds it: a step that failed names its problem and its fix. */
const getNpmValue = (npm: SetUpNpmOutcome): object => {
  const { _tag: outcome, ...details } = npm
  const message = describeNpm(npm)

  return outcome === 'Failed'
    ? { outcome, ...details, problem: message, fix: FAILED_FIX }
    : { outcome, ...details, message }
}

const getNpmLine = (npm: SetUpNpmOutcome): string =>
  `npm: ${describeNpm(npm)}${npm._tag === 'Failed' ? `. Fix: ${FAILED_FIX}.` : ''}`

/** The setup asked for: the same one, with `--private`, is the fix of a package left public. */
type GivenSetup = { target: ReleaseTarget; after: string | undefined }

/** What was done with package.json's `private`, as the answer holds it: a choice left to the owner names its fix. */
const getPrivateValue = (
  outcome: PrivateOutcome['_tag'],
  { target, after }: GivenSetup,
): { outcome: PrivateOutcome['_tag']; message: string; fix?: string } => {
  const message = COMMAND_LINE.privateOutcomes[outcome]

  if (outcome !== 'StillPublic') return { outcome, message }
  const words = `--target ${target}${after === undefined ? '' : ` --after "${after}"`} --private`

  return {
    outcome,
    message,
    fix: `ask the user whether to make it private; on their yes, run release-it-config project setup ${words}`,
  }
}

type Refusal<Code extends string> = {
  readonly code: Code
  readonly problem: string
  readonly fix: string
  /** What a destructive action would replace or remove. */
  readonly paths?: ReadonlyArray<string>
}

const refuse = <Code extends string>({
  code,
  paths,
  problem,
  fix,
}: Refusal<Code>): Answer<Code> => ({
  _tag: 'Refused',
  fault: { code, ...(paths !== undefined && { paths }), problem, fix },
})

const isInTerminal = (): boolean => process.stdin.isTTY === true && process.stdout.isTTY === true

const root = process.cwd()
const project = new NodeProject(root)

/** What makes a package private once nothing releases it: `--private` goes with a target alone. */
const MAKE_PRIVATE_FIX =
  'ask the user whether to make it private; on their yes, write "private": true in package.json'

/** Gives the project its CI alone, for `project setup --ci-only`. */
const setUpCiAlone = async (
  options: Pick<SetUpCiAloneInput, 'target' | 'after' | 'makesPrivate' | 'allowedPaths'>,
) => {
  const ownVersions = readOwnVersions()
  const answer = new SetUpCiAloneHandler(
    project,
    new GitCliRepository(root),
    new PnpmWorkspace(root),
    new OxfmtFormatter(root),
  ).execute({
    ...options,
    ciTemplate: readOwnCiTemplate(),
    vulnerabilityFixTemplate: readOwnVulnerabilityFixTemplate(),
    testConfig: await readTestConfigContract(root),
    version: ownVersions.sharedConfiguration,
    packageManager: ownVersions.packageManager,
    nodeVersion: ownVersions.nodeVersion,
  })

  if (answer._tag === 'Refused') return refuse(answer.error)

  const stillPublic = COMMAND_LINE.privateOutcomes.StillPublic
  const byHand =
    answer.written.length + answer.removed.length > 0
      ? [
          COMMAND_LINE.byHandForCiAlone.install,
          COMMAND_LINE.byHandForCiAlone.commit,
          ...(answer.left?.leavesMarketplaceSecret === true
            ? [COMMAND_LINE.byHandForCiAlone.marketplaceSecret]
            : []),
        ]
      : []

  return {
    _tag: 'Done',
    value: {
      written: answer.written,
      removed: answer.removed,
      ...(answer.left?.publishedTo === 'npm' && {
        npm: { outcome: 'ReleaseEnded', message: COMMAND_LINE.npmOutcomes.ReleaseEnded },
      }),
      ...(answer.left?.isStillPublic === true && {
        private: { outcome: 'StillPublic', message: stillPublic, fix: MAKE_PRIVATE_FIX },
      }),
      ...(byHand.length > 0 && { byHand }),
    },
    text: [
      ...answer.written.map((path) => `wrote ${path}`),
      ...answer.removed.map((path) => `removed ${path}`),
      ...(answer.written.length + answer.removed.length === 0
        ? ['wrote nothing: the project is already set up']
        : []),
      ...(answer.left?.isStillPublic === true
        ? [`private: ${stillPublic}. Fix: ${MAKE_PRIVATE_FIX}.`]
        : []),
      ...(answer.left?.publishedTo === 'npm'
        ? [`npm: ${COMMAND_LINE.npmOutcomes.ReleaseEnded}`]
        : []),
      ...(byHand.length > 0 ? ['What to do by hand:', ...byHand.map((step) => `- ${step}`)] : []),
    ],
  } as const
}

await answerCommandLine(COMMAND_LINE, process.argv.slice(2), {
  'package publish': () => {
    const answer = new PublishToNpmHandler(
      project,
      new GitCliRepository(root),
      new PnpmNpmRegistry(root),
      new PnpmWorkspace(root),
    ).execute({ interactive: isInTerminal() })

    if (answer._tag === 'Refused') return refuse(answer.error)

    return {
      _tag: answer.npm._tag === 'Failed' ? 'Stopped' : 'Done',
      value: { npm: getNpmValue(answer.npm) },
      text: [getNpmLine(answer.npm)],
    }
  },
  'skill stamp': ({ words }) => {
    const version = String(words['version'])
    const answer = new StampSkillsHandler(project).execute({ version })

    if (answer._tag === 'Refused') return refuse(answer.error)

    return {
      _tag: 'Done',
      value: { version, written: answer.written },
      text:
        answer.written.length > 0
          ? answer.written.map((path) => `stamped ${path} with ${version}`)
          : [`stamped nothing: every skill is at ${version}`],
    }
  },
  'vulnerability fix': () => {
    const answer = new FixVulnerabilitiesHandler(
      project,
      new PnpmDependencyAudit(root),
      new GitHubCiRunner(root),
      new OxfmtFormatter(root),
    ).execute()

    if (answer._tag === 'Refused') return refuse(answer.error)
    const { _tag: outcome, ...packages } = answer
    const message = COMMAND_LINE.vulnerabilityOutcomes[outcome]

    return {
      _tag: outcome === 'NonePassed' ? 'Stopped' : 'Done',
      value: { outcome, message, ...packages },
      text: [
        message,
        ...Object.entries(packages).flatMap(([what, names]) =>
          names.map((name) => `${what}: ${name}`),
        ),
      ],
    }
  },
  'project setup': async ({ options }) => {
    const {
      target,
      after,
      private: makesPrivate,
      'ci-only': isCiOnly,
      'allow-destructive': allowedPaths,
    } = setupOptionsSchema.parse(options)

    if (isCiOnly === true) return setUpCiAlone({ target, after, makesPrivate, allowedPaths })
    const answer = new SetUpProjectHandler(
      project,
      new GitCliRepository(root),
      new PnpmNpmRegistry(root),
      new PnpmWorkspace(root),
      new OxfmtFormatter(root),
    ).execute({
      target,
      after,
      makesPrivate,
      allowedPaths,
      template: readOwnTemplate(),
      ciTemplate: readOwnCiTemplate(),
      vulnerabilityFixTemplate: readOwnVulnerabilityFixTemplate(),
      testConfig: await readTestConfigContract(root),
      versions: readOwnVersions(),
      interactive: isInTerminal(),
    })

    if (answer._tag === 'Refused') return refuse(answer.error)
    const { _tag, npm, privateField, ...setUp } = answer
    const privateValue =
      privateField === undefined
        ? undefined
        : getPrivateValue(privateField._tag, { target: setUp.target, after })
    const byHand = [
      COMMAND_LINE.byHand.install,
      COMMAND_LINE.byHandForTarget[setUp.target],
      COMMAND_LINE.byHand.commit,
    ]

    return {
      _tag: npm?._tag === 'Failed' ? 'Stopped' : 'Done',
      value: {
        ...setUp,
        ...(npm !== undefined && { npm: getNpmValue(npm) }),
        ...(privateValue !== undefined && { private: privateValue }),
        byHand,
      },
      text: [
        `release target: ${setUp.target}`,
        ...(setUp.monorepoPackages.length > 0
          ? [`${COMMAND_LINE.monorepoPublishes}: ${setUp.monorepoPackages.join(', ')}`]
          : []),
        `the release runs after the CI workflow "${setUp.chainedAfter}" passes on main`,
        ...(setUp.written.length > 0
          ? setUp.written.map((path) => `wrote ${path}`)
          : ['wrote nothing: the project is already set up']),
        ...setUp.keptChecks.map((check) => `kept the project's check before a release: ${check}`),
        ...(setUp.packageManager === undefined
          ? []
          : [`${COMMAND_LINE.packageManagerMoved}: ${setUp.packageManager}`]),
        ...(setUp.nodeVersion === undefined
          ? []
          : [`${COMMAND_LINE.nodeVersionWritten}: ${setUp.nodeVersion}`]),
        ...(npm === undefined ? [] : [getNpmLine(npm)]),
        ...(privateValue === undefined
          ? []
          : [
              `private: ${privateValue.message}${privateValue.fix === undefined ? '' : `. Fix: ${privateValue.fix}.`}`,
            ]),
        'What to do by hand:',
        ...byHand.map((step) => `- ${step}`),
      ],
    }
  },
})
