/** Writes the files a setup made, printed by the project's own formatter: the ones that change, alone. */
import type { FormatterPort } from '#/release/domain/formatter.port'
import type { ProjectPort } from '#/release/domain/project.port'

/** The paths written: a file the project already holds as it would be written is left out. */
export const writeProjectFiles = (
  project: ProjectPort,
  formatter: FormatterPort,
  files: ReadonlyMap<string, string>,
): Array<string> =>
  [...files].flatMap(([path, printed]) => {
    const text = formatter.format(path, printed)

    if (project.readText(path) === text) return []
    project.writeText(path, text)

    return [path]
  })
