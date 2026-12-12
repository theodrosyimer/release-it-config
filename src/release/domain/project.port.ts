/** The project the setup runs in, as it reads and writes it: every path from the project's root. */
export interface ProjectPort {
  /** A file's text, none when the file does not exist. */
  readText: (path: string) => string | undefined
  /** Writes a file's text, making its folders; an executable one can be run, as a git hook. */
  writeText: (path: string, text: string, options?: { executable: boolean }) => void
  /** The names of the files in a folder, none when the folder does not exist. */
  listFiles: (folder: string) => Array<string>
  /** Removes a file or a folder with what it holds; nothing when it does not exist. */
  removePath: (path: string) => void
}
