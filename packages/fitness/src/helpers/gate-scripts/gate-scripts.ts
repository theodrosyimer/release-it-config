/**
 * The scripts a commit gate calls, read by delivery/continuous-integration/pre-commit-reach and
 * delivery/verification/exhaustive-arbitrary.
 */

/** The scripts that are a commit gate: the one a hook runs, and the one it times. */
export const GATES: ReadonlyArray<string> = ['verify:pre-commit', 'verify:pre-commit:run']

// The options of pnpm whose value is the next word, never a script's name
const OPTIONS_WITH_VALUE = ['--filter', '-F', '--dir', '-C']

// pnpm's own commands that run a program or manage packages: what follows is no script
const PNPM_COMMANDS = ['exec', 'dlx', 'install', 'add', 'remove', 'publish', 'create']

// The words a runner is given that are no option, nor an option's value
const listOperands = (words: ReadonlyArray<string>): Array<string> =>
  words.filter(
    (word, index) => !word.startsWith('-') && !OPTIONS_WITH_VALUE.includes(words[index - 1] ?? ''),
  )

// The scripts one command calls: its words, from the runner on
const listCalled = (words: ReadonlyArray<string>): Array<string> => {
  const node = words.indexOf('--run')

  if (node > 0 && words[0] === 'node') return words.slice(node + 1, node + 2)
  const at = words.findIndex((word) => word === 'pnpm' || word === 'turbo')

  if (at === -1) return []
  const [first, second, ...others] = listOperands(words.slice(at + 1))

  if (words[at] === 'turbo')
    return first === 'run' ? [second, ...others].filter((name) => name !== undefined) : []

  if (first === undefined || PNPM_COMMANDS.includes(first)) return []
  // pnpm run <name>, or pnpm <name>
  const name = first === 'run' ? second : first

  return name === undefined ? [] : [name]
}

/**
 * The names of the scripts a command calls: `pnpm <name>`, `pnpm run <name>`, `node --run <name>`,
 * `turbo run <names>`, and every known name a /pattern/ given to pnpm run matches. A word of another
 * program's, as `check` in `fitness project check`, calls none.
 *
 * @param command - A script's text.
 * @param known - The names a pattern can match.
 */
export const listNames = (command: string, known: ReadonlyArray<string>): Array<string> =>
  command
    // Each command of the line; a quoted one, given to a program that runs several, is one too
    .split(/&&|\|\||;|'(?=pnpm |turbo |node )/)
    .flatMap((part) =>
      listCalled(
        part
          .trim()
          .split(/\s+/)
          .map((word) => word.replaceAll(/^["']|["';]+$/g, '')),
      ),
    )
    .flatMap((name) => {
      const pattern = /^\/(.+)\/$/.exec(name)?.[1]

      return pattern === undefined
        ? [name]
        : known.filter((script) => new RegExp(pattern).test(script))
    })
