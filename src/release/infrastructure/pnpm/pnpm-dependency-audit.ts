/**
 * The project's vulnerable dependencies, through `pnpm audit` from its root (pnpm 12.11.2). Its exit
 * status says nothing alone: 1 for a vulnerability as for a registry that does not answer. What it
 * prints does: a report, or an error in its place.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { parse } from 'yaml'
import { z } from 'zod'

import { WORKSPACE_PATH } from '#/release/contracts/project-layout'
import type { DependencyAudit, DependencyAuditPort } from '#/release/domain/dependency-audit.port'

const reportSchema = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text)
    } catch {
      context.addIssue('not JSON')

      return z.NEVER
    }
  })
  .pipe(
    z.object({
      advisories: z.record(
        z.string(),
        z.object({
          module_name: z.string(),
          findings: z.array(z.object({ paths: z.array(z.string()) })),
        }),
      ),
    }),
  )

const workspaceSchema = z.object({
  overrides: z.record(z.string(), z.string()).default({}),
  minimumReleaseAgeExclude: z.array(z.string()).default([]),
})

/** A path is the workspace's package, then each dependency down to the vulnerable one. */
const isDirect = (path: string): boolean => path.split('>').length === 2

export class PnpmDependencyAudit implements DependencyAuditPort {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  read(): DependencyAudit | undefined {
    const all = this.report([])
    const shipped = this.report(['--prod'])

    if (all === undefined || shipped === undefined) return undefined
    const before = this.readWorkspace()

    if (spawnSync('pnpm', ['audit', '--fix'], { cwd: this.root }).status !== 0) return undefined
    const after = this.readWorkspace()

    if (before.text !== after.text) writeFileSync(before.path, before.text)

    return {
      overrides: Object.fromEntries(
        Object.entries(after.overrides).filter(([key]) => before.overrides[key] === undefined),
      ),
      releaseAgeExclusions: after.minimumReleaseAgeExclude.filter(
        (entry) => !before.minimumReleaseAgeExclude.includes(entry),
      ),
      direct: all
        .filter(({ findings }) => findings.some(({ paths }) => paths.some(isDirect)))
        .map(({ module_name: name }) => name),
      shipped: shipped.map(({ module_name: name }) => name),
    }
  }

  resolve(): boolean {
    const { status } = spawnSync(
      'pnpm',
      ['install', '--lockfile-only', '--no-frozen-lockfile', '--ignore-scripts'],
      { cwd: this.root, stdio: ['ignore', 2, 2] },
    )

    return status === 0
  }

  /** The vulnerabilities pnpm reports; none when it could not read them. */
  report(words: Array<string>) {
    const { stdout } = spawnSync('pnpm', ['audit', '--json', ...words], {
      cwd: this.root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 2],
    })
    const report = reportSchema.safeParse(stdout)

    return report.success ? Object.values(report.data.advisories) : undefined
  }

  readWorkspace() {
    const path = join(this.root, WORKSPACE_PATH)
    const text = existsSync(path) ? readFileSync(path, 'utf8') : ''

    return { path, text, ...workspaceSchema.parse(parse(text) ?? {}) }
  }
}
