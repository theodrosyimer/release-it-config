/** What pnpm says of the project's vulnerable dependencies, as its files stand. */
export type DependencyAudit = {
  /** The overrides that fix what has a fix, as `pnpm audit --fix` writes them. */
  overrides: Record<string, string>
  /** The fixes younger than the release age, as `pnpm audit --fix` lets them in. */
  releaseAgeExclusions: Array<string>
  /** The vulnerable packages a package.json names itself. */
  direct: Array<string>
  /** The vulnerable packages who installs the project gets too. */
  shipped: Array<string>
}

export interface DependencyAuditPort {
  /** Reads the audit and changes no file; none when it cannot be read. */
  read: () => DependencyAudit | undefined
  /** Resolves the lock file again from the project's files; whether pnpm could. */
  resolve: () => boolean
}
