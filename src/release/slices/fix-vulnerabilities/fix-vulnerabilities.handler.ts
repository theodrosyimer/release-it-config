/**
 * `release-it-config vulnerability fix`, which the daily workflow runs: overrides each vulnerable
 * dependency of a dependency that Renovate cannot update, and moves `main` to the ones the CI passed.
 */
import type { Executable } from '#/core/executable'
import {
  LOCK_FILE_PATH,
  VULNERABILITY_OVERRIDES_PATH,
  WORKSPACE_PATH,
} from '#/release/contracts/project-layout'
import type { CiRunnerPort } from '#/release/domain/ci-runner.port'
import type { DependencyAuditPort } from '#/release/domain/dependency-audit.port'
import type { FormatterPort } from '#/release/domain/formatter.port'
import type { ProjectPort } from '#/release/domain/project.port'
import { AuditUnreadableError } from '#/release/slices/fix-vulnerabilities/fix-vulnerabilities.errors'
import {
  type WrittenFixes,
  editFixes,
  filterFixes,
  getPackageName,
  parseWrittenFixes,
} from '#/release/slices/fix-vulnerabilities/workspace-fixes'

const CHANGED_PATHS = [WORKSPACE_PATH, LOCK_FILE_PATH, VULNERABILITY_OVERRIDES_PATH]

const NO_FIXES = { overrides: {}, minimumReleaseAgeExclude: [] }

/** A `chore`, since who installs the project gets none of its overrides: it cuts no release. */
const COMMIT_MESSAGE = 'chore(deps): override the vulnerable dependencies of dependencies'

export type FixVulnerabilitiesAnswer =
  | { _tag: 'NothingToFix' }
  /** `main` moved while the CI ran: nothing is pushed, and the next run starts over. */
  | { _tag: 'MainMoved' }
  | {
      /** `main` holds the fixes, or no fix passed the CI and it is as it was. */
      _tag: 'Landed' | 'NonePassed'
      /** The packages whose overrides the CI passed. */
      fixed: Array<string>
      /** The overrides no longer needed. */
      removed: Array<string>
      /** The packages whose overrides the CI failed. */
      failed: Array<string>
    }
  | { _tag: 'Refused'; error: AuditUnreadableError }

/** The two files a run changes, as `main` holds them. */
type ProjectFiles = { workspace: string; lockFile: string }

export class FixVulnerabilitiesHandler implements Executable<void, FixVulnerabilitiesAnswer> {
  readonly project: ProjectPort
  readonly audit: DependencyAuditPort
  readonly ciRunner: CiRunnerPort
  readonly formatter: FormatterPort

  constructor(
    project: ProjectPort,
    audit: DependencyAuditPort,
    ciRunner: CiRunnerPort,
    formatter: FormatterPort,
  ) {
    this.project = project
    this.audit = audit
    this.ciRunner = ciRunner
    this.formatter = formatter
  }

  execute(): FixVulnerabilitiesAnswer {
    const files = {
      workspace: this.project.readText(WORKSPACE_PATH) ?? '',
      lockFile: this.project.readText(LOCK_FILE_PATH) ?? '',
    }
    const written = parseWrittenFixes(this.project.readText(VULNERABILITY_OVERRIDES_PATH))

    // Without the overrides of the earlier runs, so the audit says which ones are still needed
    this.project.writeText(WORKSPACE_PATH, editFixes(files.workspace, written, NO_FIXES))
    // pnpm refuses a locked version still younger than the release age once its exclusion is gone
    const stillYoung = this.audit.resolve() ? [] : written.minimumReleaseAgeExclude

    if (stillYoung.length > 0) {
      const overridesAlone = { ...written, minimumReleaseAgeExclude: [] }
      this.project.writeText(WORKSPACE_PATH, editFixes(files.workspace, overridesAlone, NO_FIXES))
      this.audit.resolve()
    }
    const audited = this.audit.read()

    if (audited === undefined) {
      this.restore(files)

      return { _tag: 'Refused', error: new AuditUnreadableError() }
    }
    // Renovate updates a direct dependency, and an override never reaches who installs the package:
    // one on what it ships would only close GitHub's alert
    const leftOut = new Set([...audited.direct, ...audited.shipped])
    const isOverridden = (entry: string): boolean => !leftOut.has(getPackageName(entry))
    const needed = {
      overrides: Object.keys(audited.overrides).filter(isOverridden),
      minimumReleaseAgeExclude: [
        ...stillYoung,
        ...audited.releaseAgeExclusions.filter(isOverridden),
      ],
    }
    const kept = filterFixes(written, (entry, list) => needed[list].includes(entry))
    const removed = filterFixes(written, (entry, list) => !needed[list].includes(entry))
    const added = filterFixes(needed, (entry, list) => !written[list].includes(entry))
    const packages = [...new Set(added.overrides.map(getPackageName))]
    const removals = [...removed.overrides, ...removed.minimumReleaseAgeExclude]

    if (packages.length === 0 && removals.length === 0) {
      this.restore(files)

      return { _tag: 'NothingToFix' }
    }

    const check = (names: Array<string>): string | undefined => {
      this.restore(files)
      const chosen = filterFixes(added, (entry) => names.includes(getPackageName(entry)))
      this.write(
        WORKSPACE_PATH,
        editFixes(files.workspace, removed, {
          overrides: Object.fromEntries(
            Object.entries(audited.overrides).filter(([key]) => chosen.overrides.includes(key)),
          ),
          minimumReleaseAgeExclude: chosen.minimumReleaseAgeExclude,
        }),
      )
      this.write(
        VULNERABILITY_OVERRIDES_PATH,
        JSON.stringify({
          overrides: [...kept.overrides, ...chosen.overrides],
          minimumReleaseAgeExclude: [
            ...kept.minimumReleaseAgeExclude,
            ...chosen.minimumReleaseAgeExclude,
          ],
        } satisfies WrittenFixes),
      )
      this.audit.resolve()

      return this.ciRunner.check(CHANGED_PATHS, COMMIT_MESSAGE)
    }
    let commit = check(packages)
    let fixed = commit === undefined ? [] : packages

    // Each on top of the ones that passed, so what lands is a commit the CI passed as it is
    if (commit === undefined && packages.length > 1)
      for (const name of packages) {
        const passed = check([...fixed, name])

        if (passed === undefined) continue
        commit = passed
        fixed = [...fixed, name]
      }
    const failed = packages.filter((name) => !fixed.includes(name))

    if (commit === undefined) {
      this.restore(files)

      return { _tag: 'NonePassed', fixed, removed: removals, failed }
    }

    if (!this.ciRunner.land(commit)) return { _tag: 'MainMoved' }

    return { _tag: 'Landed', fixed, removed: removals, failed }
  }

  restore({ workspace, lockFile }: ProjectFiles): void {
    this.project.writeText(WORKSPACE_PATH, workspace)
    this.project.writeText(LOCK_FILE_PATH, lockFile)
  }

  write(path: string, text: string): void {
    this.project.writeText(path, this.formatter.format(path, text))
  }
}
