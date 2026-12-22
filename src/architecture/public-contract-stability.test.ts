/**
 * The public contract changes only on purpose. It is recorded in `public-contract.schema.json`; a
 * change inside the setup that alters it fails here. A deliberate change records it again with
 * `pnpm contract:record`, in the same commit, and `contract reference generate` writes its page.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { getContractJsonSchemas } from '#/release/contracts/get-contract-json-schemas'

const RECORD = resolve(import.meta.dirname, 'public-contract.schema.json')

describe('the public contract', () => {
  it('is the one recorded in public-contract.schema.json', () => {
    const recorded: unknown = JSON.parse(readFileSync(RECORD, 'utf8'))

    expect(JSON.parse(JSON.stringify(getContractJsonSchemas()))).toEqual(recorded)
  })
})
