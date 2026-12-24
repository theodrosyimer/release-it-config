/**
 * Whether a command, given as its words, makes a release: the `release` script, release-it, a package
 * manager's `publish`, `vsce publish` or `gh release create`, run by itself or by a package manager.
 */

const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn', 'bun']

/** The commands that run a package's own, `npx release-it`. */
const PACKAGE_RUNNERS = ['npx', 'pnpx', 'bunx']

/** A package manager's commands that run a script or a package: what they run follows them. */
const RUN_COMMANDS = ['run', 'exec', 'dlx', 'x']

/** The options whose value is the next word, which is then no command: `--filter publish`. */
const OPTIONS_WITH_VALUE = [
  '--filter',
  '-F',
  '--dir',
  '-C',
  '--prefix',
  '--cwd',
  '--workspace',
  '--package',
  '-p',
]

const skipOptions = (words: ReadonlyArray<string>): ReadonlyArray<string> => {
  const [first, ...others] = words

  if (first?.startsWith('-') !== true) return words

  return skipOptions(OPTIONS_WITH_VALUE.includes(first) ? others.slice(1) : others)
}

/** What a package manager runs: its own `publish`, the script `release`, or another command. */
const makesReleaseInPackage = (words: ReadonlyArray<string>): boolean => {
  const [command = '', ...others] = skipOptions(words)

  if (command === 'publish' || command === 'release') return true

  return RUN_COMMANDS.includes(command)
    ? makesReleaseInPackage(others)
    : makesRelease([command, ...others])
}

export function makesRelease([program = '', ...others]: ReadonlyArray<string>): boolean {
  // A package run at a version, `release-it@21`, its scope kept
  const name = program.replace(/(?<=.)@.*$/, '')

  if (PACKAGE_MANAGERS.includes(name)) return makesReleaseInPackage(others)

  if (PACKAGE_RUNNERS.includes(name)) return makesRelease(skipOptions(others))

  if (name === 'vsce' || name === '@vscode/vsce') return others[0] === 'publish'

  if (name === 'gh') return others[0] === 'release' && others[1] === 'create'

  return name === 'release-it'
}
