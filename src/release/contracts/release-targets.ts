/**
 * Where a project's release goes, beside the GitHub release every project makes. The setup reads
 * the target from the project's `package.json`; `--target` names it instead. The command reads
 * them from here, and the contract records them, so the contract reference and the program cannot
 * say different things.
 */
export const RELEASE_TARGETS = {
  npm: {
    description:
      "The npm public registry: the release workflow publishes with `pnpm publish --access public` through OIDC trusted publishing, after release-it's GitHub release.",
    readFrom:
      "Never read: publishing to npm is opt-in, named with `--target npm`; a project whose release workflow already publishes to npm keeps it.",
  },
  "vscode-marketplace": {
    description:
      "The VS Code Marketplace: release-it builds the extension with the project's `package` script after the bump, attaches every `*.vsix` to the GitHub release, then publishes it with `vsce publish` and the repository secret `VSCE_PAT`.",
    readFrom: "A package.json with `engines.vscode`.",
  },
  "github-release": {
    description: "The GitHub release alone: nothing is published anywhere else.",
    readFrom: "The default: a package.json with no `engines.vscode`.",
  },
  verdaccio: {
    description:
      "The owner's npm registry, Verdaccio on the Mac. Refused for now: GitHub's runners cannot reach it, and the owner's homelab runners do not exist yet.",
    readFrom: "Never read: named with `--target verdaccio`, which is refused for now.",
  },
} as const;

export type ReleaseTarget = keyof typeof RELEASE_TARGETS;

export const RELEASE_TARGET_NAMES = [
  "npm",
  "vscode-marketplace",
  "github-release",
  "verdaccio",
] as const satisfies readonly ReleaseTarget[];

/** The owner's npm registry, Verdaccio on the Mac (verdaccio-setup's README). */
export const OWNER_REGISTRY_URL = "http://192.168.1.160:4873";

/** npm's public registry, as `publishConfig.registry` may name it. */
export const NPM_REGISTRY_URL = "https://registry.npmjs.org";
