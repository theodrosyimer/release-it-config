/**
 * Records the public contract in `src/architecture/public-contract.schema.json`, which
 * fitness's contract-reference compares with the contract at every commit and in CI. Run it only
 * for a deliberate change of the contract, and commit the record with that change.
 */
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

// The package's entry, by its own name: the record holds what the contract exports, nothing else.
import { getContractJsonSchemas } from '@thyi/release-it-config'

const record = resolve(import.meta.dirname, '../src/architecture/public-contract.schema.json')
await writeFile(record, `${JSON.stringify(getContractJsonSchemas(), null, 2)}\n`)
process.stdout.write(`recorded ${record}\n`)
