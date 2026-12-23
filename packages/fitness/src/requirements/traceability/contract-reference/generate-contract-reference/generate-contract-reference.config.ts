/**
 * What the contract reference's generator does, in one place: where each package's page goes, and
 * every word the page adds of its own around what the record holds. `fitness reference generate` writes the
 * pages; the contract reference check fails on a page that is not what its record generates.
 */
import { RECORD_PATH } from '#/helpers/read-workspace-packages/read-workspace-packages'
import type { ContractReferenceConfig } from '#/requirements/traceability/contract-reference/generate-contract-reference/generate-contract-reference'

export const CONTRACT_REFERENCE_CONFIG = {
  pagePath: 'docs/contract-reference.md',
  generatedLine: `<!-- Generated from ${RECORD_PATH}. Do not edit: change the contract, record it, and fitness reference generate writes this page again. -->`,
  title: 'Contract reference of `{package}`',
  introduction:
    "What `{package}`'s contract makes possible, and nothing else: this page is generated from its recorded contract.",
  columns: { field: 'Field', type: 'Type', required: 'Required', description: 'Description' },
  required: { yes: 'yes', no: 'no' },
  formsIntroduction: 'One of these forms:',
  formCondition: 'When `{key}` is {value}: ',
  emptyValue: '(none)',
} as const satisfies ContractReferenceConfig
