/** The project the setup runs in, as it reads and writes it: every path from the project's root. */
export interface ProjectPort {
  /** A file's text, none when the file does not exist. */
  readText: (path: string) => string | undefined
  /** Writes a file's text, making its folders. */
  writeText: (path: string, text: string) => void
  /** Removes a file. */
  remove: (path: string) => void
  /** The names of the files in a folder, none when the folder does not exist. */
  listFiles: (folder: string) => Array<string>
  /** The names of everything in a folder, none when the folder does not exist. */
  listNames: (folder: string) => Array<string>
}
