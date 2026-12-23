/**
 * The scripts a commit gate names, read by delivery/continuous-integration/pre-commit-reach and
 * delivery/verification/exhaustive-arbitrary.
 */

/** The scripts that are a commit gate: the one a hook runs, and the one it times. */
export const GATES: ReadonlyArray<string> = ['verify:pre-commit', 'verify:pre-commit:run']

/**
 * The names a command holds: its words, and every known name a /pattern/ of it matches.
 *
 * @param command - A script's text.
 * @param known - The names a pattern can match.
 */
export const listNames = (command: string, known: ReadonlyArray<string>): Array<string> =>
  command.split(/\s+/).flatMap((word) => {
    const bare = word.replaceAll(/^["']|["';]+$/g, '')
    const pattern = /^\/(.+)\/$/.exec(bare)?.[1]

    return pattern === undefined ? [bare] : known.filter((name) => new RegExp(pattern).test(name))
  })
