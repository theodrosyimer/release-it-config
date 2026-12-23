/**
 * Which files are documents: a push to main that changes them alone runs no CI, since a private
 * repository pays for each run. The CI workflow and the release workflow read this one list, or a
 * release would wait for a CI run that never comes.
 */
import type { PackageJson } from '#/release/domain/package-json'

/** The documents of every project, from its root. */
const DOCUMENTS = ['docs/**', 'plan.md', 'handoff.md', 'AGENTS.md']

/** The documents a check reads: the contract reference, the rule pages, the decision records. */
const CHECKED_DOCUMENTS = ['docs/contract-reference.md', 'docs/rules/**', 'docs/adr/**']

/** The documents a push may change without a CI run, and those among them that need one. */
export type Documents = {
  readonly skipped: ReadonlyArray<string>
  readonly checked: ReadonlyArray<string>
}

/**
 * What package.json's files publishes of docs/, each as written and as a folder with all it holds:
 * nothing in its name tells a file from a folder.
 */
const listPublishedDocuments = ({ files = [] }: PackageJson): Array<string> =>
  files
    .map((path) => path.replace(/^\.\//, '').replace(/\/$/, ''))
    .filter((path) => path === 'docs' || path.startsWith('docs/'))
    .flatMap((path) => (path.includes('*') ? [path] : [path, `${path}/**`]))

/**
 * The project's documents: the checked ones are every project's, those its package.json says a
 * check reads, and those npm publishes.
 */
export const listDocuments = (packageJson: PackageJson): Documents => ({
  skipped: DOCUMENTS,
  checked: [
    ...CHECKED_DOCUMENTS,
    ...(packageJson['release-it-config']?.checkedDocuments ?? []),
    ...listPublishedDocuments(packageJson),
  ],
})
