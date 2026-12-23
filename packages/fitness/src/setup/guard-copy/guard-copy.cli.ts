#!/usr/bin/env node
// The hook Claude Code runs before a tool call in a set-up project (prd.json
// fitness/setup/agent-files): the call on standard input; a refusal on standard error with exit
// code 2, which it reads as a block; nothing and exit code 0 otherwise
import { readFileSync } from 'node:fs'

import { parseJson } from '#/helpers/parse-json/parse-json'
import { getRefusal } from '#/setup/guard-copy/guard-copy'

const refusal = getRefusal(parseJson(readFileSync(0, 'utf8')))

if (refusal !== undefined) {
  process.stderr.write(`${refusal}\n`)
  process.exitCode = 2
}
