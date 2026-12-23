/**
 * The contracts a workspace's packages record (rules/package-contract-and-its-reference.md): each
 * package that holds a record, with its folder, its name and the record as JSON. The contract
 * reference check and `fitness reference generate` read them alike.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { parseJson } from '#/helpers/parse-json/parse-json'
import {
  RECORD_PATH,
  readWorkspacePackages,
} from '#/helpers/read-workspace-packages/read-workspace-packages'

/** A package's recorded contract: its folder from the root, its name, and the record's value. */
export type RecordedContract = {
  readonly path: string
  readonly name: string
  readonly record: unknown
}

/**
 * The recorded contracts of a workspace, in the packages' order.
 *
 * @param root - The workspace's root, holding pnpm-workspace.yaml.
 */
export const readRecordedContracts = (root: string): Array<RecordedContract> =>
  readWorkspacePackages(root).flatMap(({ path, name }) => {
    const record = join(root, path, RECORD_PATH)

    return existsSync(record)
      ? [{ path, name, record: parseJson(readFileSync(record, 'utf8')) }]
      : []
  })
