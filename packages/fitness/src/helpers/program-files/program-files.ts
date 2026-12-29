/** What kind of program a file is, by its name and its first bytes, as the functions that judge code of any language read it. */

const SCRIPT = /\.[cm]?[jt]sx?$/

const OTHER_LANGUAGE =
  /\.(?:sh|bash|zsh|fish|py|rb|pl|php|lua|ps1|go|rs|swift|kt|java|c|cc|cpp|cs)$/

/**
 * Whether a file is a source of TypeScript or JavaScript.
 *
 * @param path - The file, from the project's root.
 */
export const isScript = (path: string): boolean => SCRIPT.test(path)

/**
 * Whether a file is a program in another language: by its extension, or by the #! that names what
 * runs it.
 *
 * @param file - The file, its path and its text.
 */
export const isOtherLanguageProgram = ({
  path,
  text,
}: {
  readonly path: string
  readonly text: string
}): boolean => !isScript(path) && (OTHER_LANGUAGE.test(path) || text.startsWith('#!'))
