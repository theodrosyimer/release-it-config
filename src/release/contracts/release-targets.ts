/**
 * Where a project's release goes, beside the GitHub release every project makes. The setup reads
 * the target from the project's `package.json`; `--target` names it instead. The command reads
 * them from here, and the contract records them, so the contract reference and the program cannot
 * say different things.
 */
export const RELEASE_TARGETS = {
  npm: {
    description:
      "npm's public registry, after the GitHub release. The workflow publishes with `pnpm publish --access public`, without a token, because npm trusts it (OIDC trusted publishing). From a public repository it publishes with the package's provenance, or not at all; npm makes none for a private one. The first publish is by hand (`commandLine.commands`, `package publish`).",
    readFrom: 'Never read: I name it with `--target npm`, on every run.',
  },
  'vscode-marketplace': {
    description:
      "The VS Code Marketplace. release-it builds the extension with the project's `package` script, attaches every `*.vsix` to the GitHub release, then publishes with `vsce publish` and the secret `VSCE_PAT`.",
    readFrom: 'A package.json with `engines.vscode`.',
  },
  'github-packages': {
    description:
      "GitHub's own npm registry, for my private tools, after the GitHub release. The workflow publishes with `pnpm publish` and its own `GITHUB_TOKEN` (`packages: write`), the first version included. The package must be scoped to its repository's owner.",
    readFrom: 'Never read: I name it with `--target github-packages`, on every run.',
  },
  'github-release': {
    description: 'A GitHub release, and nothing published anywhere else.',
    readFrom: 'The default: a package.json with no `engines.vscode`.',
  },
  verdaccio: {
    description:
      "My own npm registry, on my Mac. Refused for now: GitHub's runners cannot reach it, and I have no runner of my own yet.",
    readFrom: 'Never read: I name it with `--target verdaccio`.',
  },
} as const

export type ReleaseTarget = keyof typeof RELEASE_TARGETS

export const RELEASE_TARGET_NAMES = [
  'npm',
  'vscode-marketplace',
  'github-packages',
  'github-release',
  'verdaccio',
] as const satisfies ReadonlyArray<ReleaseTarget>

/** npm's public registry, as `publishConfig.registry` may name it. */
export const NPM_REGISTRY_URL = 'https://registry.npmjs.org'

/** GitHub Packages' npm registry, which `--target github-packages` publishes to. */
export const GITHUB_PACKAGES_REGISTRY_URL = 'https://npm.pkg.github.com'
