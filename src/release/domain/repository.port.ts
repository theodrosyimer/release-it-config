/** The project's git repository, as the setup reads it. */
export interface RepositoryPort {
  /**
   * The latest tag reachable from HEAD, as release-it finds it without a `git.tagName`
   * (`git describe --tags --match=* --abbrev=0`); none when the project has no tag or no git.
   */
  findLatestTag: () => string | undefined
  /** Whether HEAD is the commit the tag names, and the working tree holds no change. */
  isCleanAt: (tag: string) => boolean
  /** Where git's `core.hooksPath` points, none when it is not set. */
  findHooksPath: () => string | undefined
  /** The GitHub repository `origin` names, as `owner/name`; none when origin is not on github.com. */
  findGitHubRepository: () => string | undefined
}
