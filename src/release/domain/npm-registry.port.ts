/**
 * npm, as the setup uses it for a project that publishes there: whether npm holds the package and its
 * release, the publish by hand, and its trusted publisher. Publishing and adding a trusted publisher each stop for
 * the owner's two-factor approval, which npm requires and no agent can give
 * (docs/npm-first-publish-and-trusted-publisher.md).
 */
export interface NpmRegistryPort {
  /** Whether npm holds a package by this name. */
  isPublished: (name: string) => boolean
  /** Whether npm holds this version of the package. */
  holdsVersion: (name: string, version: string) => boolean
  /** Whether the owner is signed in to npm, signing them in when they are not. */
  signIn: () => boolean
  /** Runs the project's `build` script; whether it succeeded. */
  build: () => boolean
  /** Publishes the project as it is, `pnpm publish --access public`; whether it succeeded. */
  publish: () => boolean
  /** Publishes every package of the workspace that is not private, `pnpm -r publish --access public`. */
  publishWorkspace: () => boolean
  /** Makes the release workflow the package's trusted publisher; whether it is, now or already. */
  trust: (name: string, repository: string, workflowFile: string) => boolean
  /** The versions npm lists for the package, none when it holds no such package. */
  listVersions: (name: string) => Array<string>
  /** Unpublishes one version of the package; whether it succeeded. */
  unpublish: (name: string, version: string) => boolean
}
