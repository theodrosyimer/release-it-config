/** The project's pnpm workspace, as the setup reads it: every package pnpm knows of, its root included. */
export type WorkspacePackage = {
  name: string | undefined
  /** From the project's root: `.` for the root itself. */
  path: string
  isPrivate: boolean
  /** The names of its package.json scripts. */
  scripts: Array<string>
  /** The file each command of its `bin` runs, from its folder. */
  bin: Record<string, string>
}

export interface WorkspacePort {
  /** The workspace's packages, as `pnpm ls -r` lists them. */
  listPackages: () => Array<WorkspacePackage>
}
