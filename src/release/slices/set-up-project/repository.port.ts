/** The project's git repository, as the setup reads it. */
export interface RepositoryPort {
  /**
   * The latest tag reachable from HEAD, as release-it finds it without a `git.tagName`
   * (`git describe --tags --match=* --abbrev=0`); none when the project has no tag or no git.
   */
  findLatestTag(): string | undefined;
}
