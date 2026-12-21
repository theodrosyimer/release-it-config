/**
 * The shared configuration a project extends: this package, installed as a development dependency
 * at an exact version, which Renovate updates. The command reads it from here, and the contract
 * records it.
 */
import type { ReleaseTarget } from '#/release/contracts/release-targets'

export const SHARED_CONFIGURATION = {
  packageName: '@thyi/release-it-config',
  description:
    'Every project extends the configuration of this package, installed at an exact version. When I change it, Renovate updates each project.',
  extendsPaths: {
    npm: './node_modules/@thyi/release-it-config',
    'github-packages': './node_modules/@thyi/release-it-config',
    'github-release': './node_modules/@thyi/release-it-config',
    verdaccio: './node_modules/@thyi/release-it-config',
    'vscode-marketplace': './node_modules/@thyi/release-it-config/targets/vscode-marketplace/',
  },
  guardDescription:
    'A check that runs first, and stops the release when this package is not installed. Without it, release-it would only print a warning and release with its own defaults.',
} as const satisfies {
  packageName: string
  description: string
  extendsPaths: Record<ReleaseTarget, string>
  guardDescription: string
}

/** The file the guard checks for: the shared configuration of the target the project extends. */
export const getSharedConfigurationFile = (target: ReleaseTarget): string =>
  target === 'vscode-marketplace'
    ? 'node_modules/@thyi/release-it-config/targets/vscode-marketplace/.release-it.json'
    : 'node_modules/@thyi/release-it-config/.release-it.json'

/** The hook that stops a release whose shared configuration is not installed. */
export const getGuardHook = (target: ReleaseTarget): string =>
  `test -f ${getSharedConfigurationFile(target)}`
