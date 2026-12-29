/**
 * The folders of a project its configuration names as third-party (prd.json
 * fitness/runner/third-party-folders): what a run leaves out, and the ones it cannot.
 */
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { ConfigurationIssue } from '#/runner/configuration-failures/configuration-failures'
import type { FitnessConfig } from '#/runner/fitness-config/fitness-config'

/**
 * The third-party folders of a project, each from its root.
 *
 * @param config - The project's configuration, as its schema parsed it.
 */
export const getThirdPartyFolders = ({ thirdPartyFolders = [] }: FitnessConfig): Array<string> =>
  thirdPartyFolders.map(({ folder }) => folder)

/**
 * One issue per third-party folder that holds no file: a misspelled one would leave nothing out.
 *
 * @param config - The project's configuration, as its schema parsed it.
 * @param listFiles - Lists the project's files: called only when the configuration names a folder.
 */
export const getThirdPartyIssues = (
  config: FitnessConfig,
  listFiles: () => ReadonlyArray<string>,
): Array<ConfigurationIssue> => {
  const folders = getThirdPartyFolders(config)

  if (folders.length === 0) return []
  const files = listFiles()

  return folders.flatMap((folder, index) =>
    files.some((path) => isInScope([folder], path))
      ? []
      : [
          {
            path: ['thirdPartyFolders', index, 'folder'],
            message: `${folder} holds no file of the project: name a folder from the root, with no / at its end`,
          },
        ],
  )
}
