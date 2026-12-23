/**
 * Whether a path from the project's root lies in a run's scope: every path in a full run; in a
 * scoped run, a folder of the scope or a path under one; every path when the scope is a single
 * package's root, `.`.
 *
 * @param scope - The folders a scoped run reads, each from the root; none for a full run.
 * @param path - A file or folder, from the root.
 */
export const isInScope = (scope: ReadonlyArray<string> | undefined, path: string): boolean =>
  scope === undefined ||
  scope.some((folder) => folder === '.' || path === folder || path.startsWith(`${folder}/`))
