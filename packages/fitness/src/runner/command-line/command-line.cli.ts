#!/usr/bin/env node
// The program an agent or a project's gate runs (prd.json fitness/runner/command-line):
// `node command-line.cli.ts <noun> <verb> [options]`, its answer on standard output
import { runCommandLine } from '#/runner/command-line/command-line'

await runCommandLine(process.argv.slice(2), process.cwd(), Temporal.Now.plainDateISO(), process)
