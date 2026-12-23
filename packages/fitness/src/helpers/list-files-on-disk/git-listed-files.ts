// The project's files as git lists them, read by the checks that read them (list-files-on-disk.ts)
import { spawnSync } from 'node:child_process'

/**
 * Lists the files git tracks under a root, and the untracked ones it does not ignore.
 *
 * @param root - The folder git lists, inside a git work tree.
 * @returns One path per file, relative to the root, as git prints them.
 * @throws When git cannot list the root, naming it, followed by git's own error.
 */
export function listGitFiles(root: string): Array<string> {
  const git = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })

  if (git.status !== 0) throw new Error(`Unable to list the files under ${root}:\n${git.stderr}`)

  // One path per line, each line ended by a newline: the last piece is empty
  return git.stdout.split('\n').slice(0, -1)
}
