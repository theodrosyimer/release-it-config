/**
 * Stryker signal cleanup (prd.json fitness/delivery/verification/stryker-signal-cleanup; the
 * mutation testing with Stryker note, "The sandbox"): every workspace that runs mutation tests
 * carries the signal-cleanup patch of @stryker-mutator/core, keyed in its pnpm-workspace.yaml's
 * patchedDependencies to the exact version it pins, so a run a signal stops removes its sandbox.
 */
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

import { parseDocument } from 'yaml'
import { z } from 'zod'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { parseJson } from '#/helpers/parse-json/parse-json'
import { isStrykerConfiguration, isUnderDotFolder } from '#/helpers/stryker-files/stryker-files'
import type { AtRisk, CheckResult, Failure } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const STRYKER_SIGNAL_CLEANUP_RULES = [
  'delivery/verification/stryker-signal-cleanup/patch-not-declared',
  'delivery/verification/stryker-signal-cleanup/patch-not-keyed-to-pin',
  'delivery/verification/stryker-signal-cleanup/patch-not-signal-cleanup',
  'delivery/verification/stryker-signal-cleanup/workspace-file-not-parsed',
  'delivery/verification/stryker-signal-cleanup/pending-entry-fixed',
  'delivery/verification/stryker-signal-cleanup/no-file-read',
] as const

type StrykerSignalCleanupRule = (typeof STRYKER_SIGNAL_CLEANUP_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (stryker-signal-cleanup.decisions.json, checklist-characteristic).
 */
export const STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/stryker-signal-cleanup/patch-not-declared': [
    'delivery.verification',
    'delivery.continuous-integration',
  ],
  'delivery/verification/stryker-signal-cleanup/patch-not-keyed-to-pin': [
    'delivery.configuration-management',
    'delivery.verification',
  ],
  'delivery/verification/stryker-signal-cleanup/patch-not-signal-cleanup': [
    'delivery.verification',
    'delivery.continuous-integration',
  ],
  'delivery/verification/stryker-signal-cleanup/workspace-file-not-parsed': [
    'delivery.verification',
  ],
  'delivery/verification/stryker-signal-cleanup/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/stryker-signal-cleanup/no-file-read': ['delivery.verification'],
} as const satisfies Record<StrykerSignalCleanupRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const STRYKER_SIGNAL_CLEANUP_INPUTS = [
  { input: "the project's files", emptyScenarios: ['A project with no file'] },
  { input: 'the pending list', emptyScenarios: ['Workspaces that carry the signal-cleanup patch'] },
] as const

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: StrykerSignalCleanupRule; readonly path: string }

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

const SEE_SANDBOX = 'Mutation Testing with Stryker, "The sandbox"'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

// The file pnpm reads a workspace's settings from, patchedDependencies and catalog among them:
// pnpm 11 reads none from package.json's pnpm field (pnpm.io, "Configuring")
const WORKSPACE_FILE = 'pnpm-workspace.yaml'

// The package whose signal-cleanup patch this check holds
const CORE = '@stryker-mutator/core'

// The @stryker-mutator/core a dependency field declares, when it declares one
const dependencyFieldSchema = z.object({ [CORE]: z.string().optional() }).optional()

// The part of a package's manifest this check reads: the @stryker-mutator/core it declares
const manifestSchema = z.object({
  dependencies: dependencyFieldSchema,
  devDependencies: dependencyFieldSchema,
})

// The @stryker-mutator/core a file of the project declares, as written: none unless it is a
// package's manifest that declares one, outside the copy a sandbox left behind
const getSpecifier = (root: string, path: string): string | undefined => {
  if (basename(path) !== 'package.json' || isUnderDotFolder(path)) return undefined

  const manifest = manifestSchema.safeParse(parseJson(readFileSync(join(root, path), 'utf8'))).data

  return manifest?.dependencies?.[CORE] ?? manifest?.devDependencies?.[CORE]
}

// The folders from a file's own up to the root: packages/kernel/package.json → packages/kernel,
// packages, .
const getFolders = (path: string): Array<string> => {
  const folder = dirname(path)

  return folder === '.' ? ['.'] : [folder, ...getFolders(folder)]
}

// The workspace a file belongs to, as pnpm finds it: the nearest folder holding a
// pnpm-workspace.yaml, from its own up; its own folder when none does
const getWorkspace = (workspaceFolders: ReadonlySet<string>, path: string): string =>
  getFolders(path).find((folder) => workspaceFolders.has(folder)) ?? dirname(path)

// A file that makes its workspace run mutation tests: a Stryker configuration, or a manifest
// that declares @stryker-mutator/core, with what it declares
type Runner = { readonly workspace: string; readonly specifier: string | undefined }

// The parts of a workspace file this check reads, each on its own so a field that breaks its
// schema hides no other: the patches pnpm applies, and the version its catalog gives
// @stryker-mutator/core
const patchesSchema = z.object({ patchedDependencies: z.record(z.string(), z.string()) })

const catalogSchema = z.object({ catalog: z.object({ [CORE]: z.string() }) })

// A workspace file once read: its content, none when the workspace has no pnpm-workspace.yaml, or
// why it does not parse
type WorkspaceFile =
  | { readonly _tag: 'Read'; readonly content: unknown }
  | { readonly _tag: 'NotParsed'; readonly reason: string }

// A workspace file pnpm itself cannot read is reported, never thrown nor read in part: yaml's
// parser recovers what it can (a quote left open turns the patches into one string), so its
// errors are read before its content
const readWorkspaceFile = (
  root: string,
  workspaceFolders: ReadonlySet<string>,
  workspace: string,
): WorkspaceFile => {
  if (!workspaceFolders.has(workspace)) return { _tag: 'Read', content: undefined }

  const document = parseDocument(readFileSync(join(root, workspace, WORKSPACE_FILE), 'utf8'))
  const [error] = document.errors

  if (error === undefined) return { _tag: 'Read', content: document.toJS() }

  // The parser's reason, without the excerpt of the file it quotes after a colon and a line break
  return { _tag: 'NotParsed', reason: error.message.replace(/:\n[\s\S]*/u, '') }
}

// Whether a patch key patches @stryker-mutator/core: its name alone, or a version or a range
// after it (pnpm.io, "pnpm patch", patchedDependencies)
const isCoreKey = (key: string): boolean => key === CORE || key.startsWith(`${CORE}@`)

// The version a specifier pins, a catalog's read from the workspace file
const resolvePin = (specifier: string, catalogPin: string | undefined): string =>
  specifier === 'catalog:' && catalogPin !== undefined ? catalogPin : specifier

// What the signal-cleanup patch is told by: its listener loop calls process.prependListener (the
// Stryker note, "The sandbox": after pnpm install, check the patched file)
const SIGNAL_CLEANUP_CALL = 'process.prependListener('

// What the check knows of the project: its root, the files git lists and the folders holding a
// pnpm-workspace.yaml
type Project = {
  readonly root: string
  readonly files: ReadonlySet<string>
  readonly workspaceFolders: ReadonlySet<string>
}

// The failures of one patch a workspace keys to @stryker-mutator/core: none when it is in the
// tree and is the signal-cleanup patch
const getPatchFailures = (project: Project, workspace: string, patch: string): Array<Failure> => {
  const path = join(workspace, patch)

  if (!project.files.has(path))
    return [
      createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-signal-cleanup/patch-not-signal-cleanup',
        path,
        problem: `git lists no such file, which the workspace's patchedDependencies names for ${CORE}: no install can apply it`,
        fix: 'commit the signal-cleanup patch at this path',
        see: SEE_SANDBOX,
      }),
    ]

  if (readFileSync(join(project.root, path), 'utf8').includes(SIGNAL_CLEANUP_CALL)) return []

  return [
    createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
      rule: 'delivery/verification/stryker-signal-cleanup/patch-not-signal-cleanup',
      path,
      problem:
        "it calls no process.prependListener: it does not remove a run's sandbox on a signal",
      fix: 'replace it with the signal-cleanup patch',
      see: SEE_SANDBOX,
    }),
  ]
}

// The failures of one workspace that runs mutation tests, given the specifiers its manifests
// declare
const getFailures = (
  project: Project,
  workspace: string,
  specifiers: ReadonlyArray<string>,
): Array<Failure> => {
  const workspaceFile = readWorkspaceFile(project.root, project.workspaceFolders, workspace)

  if (workspaceFile._tag === 'NotParsed')
    return [
      createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-signal-cleanup/workspace-file-not-parsed',
        path: join(workspace, WORKSPACE_FILE),
        problem: `it does not parse as YAML, so its patch of ${CORE} is unknown: ${workspaceFile.reason}`,
        see: SEE_SANDBOX,
      }),
    ]

  const patches = patchesSchema.safeParse(workspaceFile.content).data?.patchedDependencies ?? {}
  const corePatches = Object.entries(patches).filter(([key]) => isCoreKey(key))
  const coreKeys = corePatches.map(([key]) => key)

  if (coreKeys.length === 0)
    return [
      createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-signal-cleanup/patch-not-declared',
        path: join(workspace, WORKSPACE_FILE),
        problem:
          'the workspace runs mutation tests and patches no @stryker-mutator/core: a run a signal stops keeps its sandbox',
        fix: 'add the signal-cleanup patch to its patchedDependencies, keyed to the exact @stryker-mutator/core version the workspace pins',
        see: SEE_SANDBOX,
      }),
    ]

  const catalogPin = catalogSchema.safeParse(workspaceFile.content).data?.catalog[CORE]
  const versions = [...new Set(specifiers.map((specifier) => resolvePin(specifier, catalogPin)))]

  // The key is the exact version pinned, which ties the patch to the pin (the Stryker note,
  // "The sandbox"): a name alone or a range carries an old patch to a new version unseen
  const unkeyed = versions
    .sort()
    .filter((version) => !coreKeys.includes(`${CORE}@${version}`))
    .map((version) =>
      createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-signal-cleanup/patch-not-keyed-to-pin',
        path: join(workspace, WORKSPACE_FILE),
        problem: `${CORE} ${version}, which the workspace pins, has no patch keyed to it exactly: its patch keys are ${coreKeys.map((key) => `'${key}'`).join(', ')}`,
        fix: `key the signal-cleanup patch '${CORE}@${version}', the exact version the workspace pins`,
        see: SEE_SANDBOX,
      }),
    )

  return [
    ...unkeyed,
    ...corePatches.flatMap(([, patch]) => getPatchFailures(project, workspace, patch)),
  ]
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (failure: Failure, entry: PendingEntry): boolean =>
  failure.rule === entry.rule && failure.path === entry.path

/**
 * The check as the runner runs it: its failures, and the notices of the rules that read nothing.
 *
 * @param root - The project's root, inside a git work tree.
 * @param pending - The failures the project's pending list names, each its rule and its path.
 */
export const checkStrykerSignalCleanup = (
  root: string,
  pending: ReadonlyArray<PendingEntry>,
  scope?: ReadonlyArray<string>,
): CheckResult => {
  const files = listFilesOnDisk(root)

  // A scan that reads no file has missed the project rather than proven it clean
  if (files.length === 0)
    return {
      failures: [
        createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/stryker-signal-cleanup/no-file-read',
          path: '.',
          problem: 'the check read no file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }

  const workspaceFolders = new Set(
    files.filter((path) => basename(path) === WORKSPACE_FILE).map((path) => dirname(path)),
  )
  const project = { root, files: new Set(files), workspaceFolders }
  // A workspace runs mutation tests when it holds a Stryker configuration or pins Stryker's core;
  // a scoped run reads them under its folders alone, and its workspace files wherever they sit
  const runners = files
    .filter((path) => isInScope(scope, path))
    .flatMap((path): Array<Runner> => {
      const specifier = getSpecifier(root, path)

      if (specifier === undefined && !isStrykerConfiguration(path)) return []

      return [{ workspace: getWorkspace(workspaceFolders, path), specifier }]
    })
  const workspaces = [...new Set(runners.map(({ workspace }) => workspace))].sort()
  const failures = workspaces.flatMap((workspace) =>
    getFailures(
      project,
      workspace,
      runners.flatMap((runner) =>
        runner.workspace === workspace && runner.specifier !== undefined ? [runner.specifier] : [],
      ),
    ),
  )

  // A listed failure is skipped; an entry that matches no failure no longer needs the list
  const unlisted = failures.filter((failure) => !pending.some((entry) => isListed(failure, entry)))
  const fixed = pending
    .filter((entry) => !failures.some((failure) => isListed(failure, entry)))
    .map(({ path }) =>
      createRuleFailure(STRYKER_SIGNAL_CLEANUP_CHARACTERISTICS_BY_RULE, {
        rule: 'delivery/verification/stryker-signal-cleanup/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    )

  return {
    failures: [...unlisted, ...fixed],
    // A rule that read nothing leaves a notice, never a failure: a project with neither runs no
    // mutation test
    notices:
      workspaces.length === 0
        ? [
            {
              rule: 'delivery/verification/stryker-signal-cleanup/patch-not-declared',
              path: '.',
              message:
                'the rule read nothing: no Stryker configuration and no @stryker-mutator/core dependency',
            },
          ]
        : [],
  }
}
