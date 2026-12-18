/**
 * The project's own formatter: a file the setup writes is printed as the project prints it, so the
 * project's format check accepts it whatever its configuration says.
 */
export interface FormatterPort {
  /** The text as the project's formatter prints the file at `path`; the text itself without one. */
  format: (path: string, text: string) => string
}
