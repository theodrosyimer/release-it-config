/** pnpm's audit for the scenarios: what it answers is set by the test. */
import type { DependencyAudit, DependencyAuditPort } from '#/release/domain/dependency-audit.port'

export class DependencyAuditFake implements DependencyAuditPort {
  auditToReturn: DependencyAudit | undefined = {
    overrides: {},
    releaseAgeExclusions: [],
    direct: [],
    shipped: [],
  }
  /** What each resolution answers, in order; true once there is none left. */
  resolutionsToReturn: Array<boolean> = []

  read(): DependencyAudit | undefined {
    return this.auditToReturn
  }

  resolve(): boolean {
    return this.resolutionsToReturn.shift() ?? true
  }
}
