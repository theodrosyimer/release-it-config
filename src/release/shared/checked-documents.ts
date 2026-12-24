/**
 * Which files are documents: a push to main that changes them alone runs no CI, since a private
 * repository pays for each run. The CI workflow and the release workflow read this one list, or a
 * release would wait for a CI run that never comes.
 *
 * Every entry is the plain path of a file or of a folder with all it holds, never a pattern: GitHub
 * and git read `*`, `**`, `?` and `+` differently, and the two workflows must agree on every file.
 */
import { type PackageJson, isPlainPath } from '#/release/domain/package-json'

/** The documents of every project, from its root. */
const DOCUMENTS = ['docs', 'plan.md', 'handoff.md', 'AGENTS.md']

/** The documents a check reads: the contract reference, the rule pages, the decision records. */
const CHECKED_DOCUMENTS = ['docs/contract-reference.md', 'docs/rules', 'docs/adr']

/** The documents a push may change without a CI run, and those among them that need one. */
export type Documents = {
  readonly skipped: ReadonlyArray<string>
  readonly checked: ReadonlyArray<string>
}

/** No document at all: every push runs the CI, and the release takes the tested commit alone. */
export const NO_DOCUMENTS: Documents = { skipped: [], checked: [] }

const isWithin = (path: string, folders: ReadonlyArray<string>): boolean =>
  folders.some((folder) => path === folder || path.startsWith(`${folder}/`))

/**
 * What an entry of package.json's files publishes of the documents. An entry that is a pattern is
 * read up to its first wildcard, the folder it searches: all the documents when it starts with one.
 * An entry npm leaves out (`!`) publishes nothing.
 */
const listPublished = (entry: string, documents: ReadonlyArray<string>): ReadonlyArray<string> => {
  if (entry.startsWith('!')) return []
  const names = entry.split('/').filter((name) => name !== '' && name !== '.')
  const pattern = names.findIndex((name) => !isPlainPath(name))
  const folder = (pattern === -1 ? names : names.slice(0, pattern)).join('/')

  // The root itself (`./`), or a pattern that starts at it
  if (folder === '') return documents

  return isWithin(folder, documents) ? [folder] : []
}

/** The first document package.json says a check reads that is no plain path; none when each is one. */
export const findInvalidDocument = (packageJson: PackageJson): string | undefined =>
  packageJson['release-it-config']?.checkedDocuments?.find((entry) => !isPlainPath(entry))

/** What the setup knows of the project beyond its package.json. */
export type DocumentFacts = {
  /** `docs/` holds a package, its own or the workspace's: code, which needs the CI. */
  readonly docsHoldPackage: boolean
  /** The package is published with no `files` field: npm takes every file, the documents too. */
  readonly publishesEveryFile: boolean
}

/**
 * The project's documents. `docs/` is none when it holds a package. The checked ones are every
 * project's, those its package.json says a check reads, and those the package publishes.
 */
export const listDocuments = (
  packageJson: PackageJson,
  { docsHoldPackage, publishesEveryFile }: DocumentFacts,
): Documents => {
  const skipped = DOCUMENTS.filter((path) => !(docsHoldPackage && path === 'docs'))
  const checked = [
    ...CHECKED_DOCUMENTS,
    ...(packageJson['release-it-config']?.checkedDocuments ?? []),
    ...(publishesEveryFile ? skipped : []),
    ...(packageJson.files ?? []).flatMap((entry) => listPublished(entry, skipped)),
  ]

  return { skipped, checked: [...new Set(checked)].filter((path) => isWithin(path, skipped)) }
}
