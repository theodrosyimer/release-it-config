/**
 * The contract in a form any language reads: the command line's words, and where the commands read and
 * write in a project, each as plain data. The contract reference is generated from this record alone
 * (rules/package-contract-and-its-reference.md), and `contract reference check` compares it with this.
 */
import { COMMAND_LINE } from '#/release/contracts/command-line'
import { PROJECT_LAYOUT } from '#/release/contracts/project-layout'

export const getContractJsonSchemas = () => ({
  commandLine: COMMAND_LINE,
  projectLayout: PROJECT_LAYOUT,
})
