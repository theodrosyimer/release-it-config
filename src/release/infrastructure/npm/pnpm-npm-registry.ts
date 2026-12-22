/**
 * npm through pnpm and npm's own command line, from the project's root. Signing in, publishing and
 * adding a trusted publisher inherit the terminal, so npm's prompts reach the owner.
 *
 * `pnpm login` keeps the sign-in in pnpm's own `auth.ini`, never `~/.npmrc`, so npm 12 answers 401
 * until it is pointed there (docs/npm-first-publish-and-trusted-publisher.md; measured again on
 * 2026-12-10: `npx npm@latest whoami` 401, the same with `--userconfig <auth.ini>` the account).
 * The flag follows `npm@latest`, so it reaches that npm alone and `npx` keeps `~/.npmrc`. It is
 * one word, `--userconfig=<file>`: `npm trust` reads `--userconfig <file>` as a flag and a stray
 * positional argument, `EUSAGE` (npm 12.2.3, 2026-12-10: the owner's first publish of 0.2.0, then
 * both forms with `--dry-run`, the one-word form accepted).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempDisposableSync, readFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

import { z } from 'zod'

import type { NpmRegistryPort } from '#/release/domain/npm-registry.port'

/** `pnpm view <name> versions --json`: a list, or the one version as a string. */
const versionsSchema = z.union([z.array(z.string()), z.string().transform((version) => [version])])

const NOT_HELD_PATTERN = /ERR_PNPM_FETCH_404|Not Found - 404/

/** pnpm 12.11.2 and 12.30.1, for a version npm does not hold of a package it holds. */
const VERSION_NOT_HELD_CODE = 'ERR_PNPM_PACKAGE_NOT_FOUND'

/** npm 12's refusal of a trusted publisher the package has already. */
const ALREADY_TRUSTED_PATTERN = /E409[\s\S]*trusted publisher configuration[\s\S]*already exists/

/**
 * Runs the command given after the file, its standard error shown as it comes and kept in the
 * file, the terminal still its input and its output, and exits with the command's own code.
 */
const KEEP_STANDARD_ERROR =
  'file=$1; shift; { "$@" 2>&1 1>&3 3>&- | tee "$file" >&2; exit "${PIPESTATUS[0]}"; } 3>&1'

/** Where pnpm keeps its sign-in: macOS's preferences, else the XDG configuration folder. */
const getPnpmAuthFiles = (): Array<string> => [
  join(homedir(), 'Library', 'Preferences', 'pnpm', 'auth.ini'),
  join(process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config'), 'pnpm', 'auth.ini'),
]

/** pnpm's sign-in for npm 12, one word, as `npm trust` takes it; none when pnpm keeps none. */
const getUserconfigArguments = (): Array<string> => {
  const authFile = getPnpmAuthFiles().find((file) => existsSync(file))

  return authFile === undefined ? [] : [`--userconfig=${authFile}`]
}

export class PnpmNpmRegistry implements NpmRegistryPort {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  isPublished(name: string): boolean {
    const { status, stderr } = spawnSync('pnpm', ['view', name, 'name'], {
      cwd: this.root,
      encoding: 'utf8',
    })

    if (status === 0) return true

    // pnpm 12.11.2, for a package npm does not hold: "ERR_PNPM_FETCH_404 … Not Found - 404", exit 1.
    if (NOT_HELD_PATTERN.test(stderr)) return false
    throw new Error(`pnpm view ${name} failed: ${stderr.trim()}`)
  }

  holdsVersion(name: string, version: string): boolean {
    const { status, stdout, stderr } = spawnSync(
      'pnpm',
      ['view', `${name}@${version}`, 'version'],
      { cwd: this.root, encoding: 'utf8' },
    )

    if (status === 0) return true
    const output = `${stdout}${stderr}`

    if (output.includes(VERSION_NOT_HELD_CODE)) return false
    throw new Error(`pnpm view ${name}@${version} failed: ${output.trim()}`)
  }

  signIn(): boolean {
    const signedIn = spawnSync('pnpm', ['whoami'], { cwd: this.root, stdio: 'ignore' })

    return signedIn.status === 0 || this.runInTerminal('pnpm', ['login'])
  }

  build(): boolean {
    return this.runInTerminal('pnpm', ['build'])
  }

  // pnpm's own git checks refuse a commit on no branch, which a release's tag is once main has moved
  // past it. The command publishes only from that tag with a clean tree (NpmPublisher.plan)
  publish(): boolean {
    return this.runInTerminal('pnpm', ['publish', '--access', 'public', '--no-git-checks'])
  }

  publishWorkspace(): boolean {
    return this.runInTerminal('pnpm', ['-r', 'publish', '--access', 'public', '--no-git-checks'])
  }

  trust(name: string, repository: string, workflowFile: string): boolean {
    using folder = mkdtempDisposableSync(join(tmpdir(), 'release-it-config-'))
    const errorFile = join(folder.path, 'stderr.txt')
    const trusted = this.runInTerminal('bash', [
      '-c',
      KEEP_STANDARD_ERROR,
      'bash',
      errorFile,
      'npx',
      '--yes',
      'npm@latest',
      'trust',
      'github',
      name,
      '--file',
      workflowFile,
      '--repository',
      repository,
      '--allow-publish',
      ...getUserconfigArguments(),
    ])

    return trusted || ALREADY_TRUSTED_PATTERN.test(readFileSync(errorFile, 'utf8'))
  }

  listVersions(name: string): Array<string> {
    const { status, stdout, stderr } = spawnSync('pnpm', ['view', name, 'versions', '--json'], {
      cwd: this.root,
      encoding: 'utf8',
    })

    if (status === 0) return versionsSchema.parse(JSON.parse(stdout))

    // With --json, pnpm prints its error on standard output (12.30.1), so both streams are read.
    const output = `${stdout}${stderr}`

    if (NOT_HELD_PATTERN.test(output)) return []
    throw new Error(`pnpm view ${name} versions failed: ${output.trim()}`)
  }

  unpublish(name: string, version: string): boolean {
    return this.runInTerminal('npx', [
      '--yes',
      'npm@latest',
      'unpublish',
      `${name}@${version}`,
      ...getUserconfigArguments(),
    ])
  }

  runInTerminal(command: string, words: Array<string>): boolean {
    return spawnSync(command, words, { cwd: this.root, stdio: 'inherit' }).status === 0
  }
}
