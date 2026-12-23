/**
 * The contract references written (prd.json fitness/requirements/traceability/write-contract-references): each
 * package that records its contract gets the page its record generates, where the generator's
 * configuration puts it. `fitness reference generate --staged` is the pre-commit hook's form: it writes the
 * pages only when the staged change touches a record, a page or the copy of the functions, then
 * stages every page, so a page edited by hand and restored in the work tree never reaches a commit.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'

import { readRecordedContracts } from '#/helpers/read-recorded-contracts/read-recorded-contracts'
import { RECORD_PATH } from '#/helpers/read-workspace-packages/read-workspace-packages'
import { generateContractReference } from '#/requirements/traceability/contract-reference/generate-contract-reference/generate-contract-reference'
import { CONTRACT_REFERENCE_CONFIG } from '#/requirements/traceability/contract-reference/generate-contract-reference/generate-contract-reference.config'
import { COPY_FOLDER } from '#/setup/copy-functions/copy-functions'

// The paths git stages in the work tree at a root
const getStagedPaths = (root: string): Array<string> =>
  execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path.length > 0)

// A package's page, from the root: a single package's root, at `.`, adds no prefix
const getPagePath = (packagePath: string): string =>
  posix.join(packagePath, CONTRACT_REFERENCE_CONFIG.pagePath)

/**
 * Writes the contract reference of every package that records its contract.
 *
 * @param root - The workspace's root, holding pnpm-workspace.yaml.
 * @param staged - The pre-commit hook's form: write only for a staged change that can change a
 *   page, then stage every page.
 * @returns The pages it changed, from the root.
 */
export const writeContractReferences = (root: string, staged: boolean): Array<string> => {
  const contracts = readRecordedContracts(root)
  // A staged change can change a page when it touches a record, a page or the functions' copy
  const isTrigger = (path: string): boolean =>
    path.startsWith(`${COPY_FOLDER}/`) ||
    contracts.some(
      (contract) =>
        path === posix.join(contract.path, RECORD_PATH) || path === getPagePath(contract.path),
    )

  if (staged && !getStagedPaths(root).some(isTrigger)) return []

  const written = contracts.flatMap(({ path, name, record }) => {
    const page = join(root, getPagePath(path))
    const content = generateContractReference({
      packageName: name,
      record,
      config: CONTRACT_REFERENCE_CONFIG,
    })

    if (existsSync(page) && readFileSync(page, 'utf8') === content) return []

    mkdirSync(dirname(page), { recursive: true })
    writeFileSync(page, content)

    return [getPagePath(path)]
  })

  if (staged)
    execFileSync('git', ['add', '--', ...contracts.map(({ path }) => getPagePath(path))], {
      cwd: root,
    })

  return written
}
