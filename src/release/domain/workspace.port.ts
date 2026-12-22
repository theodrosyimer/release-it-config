/** The project's pnpm workspace, as the setup reads it: every package pnpm knows of, its root included. */
export type WorkspacePackage = {
  name: string | undefined
  /** From the project's root: `.` for the root itself. */
  path: string
  isPrivate: boolean
  /** The names of its package.json scripts. */
  scripts: Array<string>
}

export interface WorkspacePort {
  /** The workspace's packages, as `pnpm ls -r` lists them. */
  listPackages: () => Array<WorkspacePackage>
}

/**
 * The packages a monorepo publishes: its workspace packages that are not private, the root left out.
 * One version for all of them (owner, 2026-12-10): the root's.
 */
export const getPublishedPackageNames = (packages: Array<WorkspacePackage>): Array<string> =>
  packages.flatMap((workspacePackage) =>
    workspacePackage.path !== '.' &&
    !workspacePackage.isPrivate &&
    workspacePackage.name !== undefined
      ? [workspacePackage.name]
      : [],
  )
