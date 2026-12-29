/**
 * The command line agents run (prd.json fitness/runner/command-line; AGENTS.md, "Design guidelines"):
 * each command of `COMMAND_LINE` and its function. `answerCommandLine` reads the words from that same
 * definition and prints every answer, so nothing here prints.
 */
import { resolve } from 'node:path'

import type { GivenWords, RunningProcess } from '@thyi/command-line'
import { answerCommandLine } from '@thyi/command-line'

import type { FitnessAnswer } from '#/runner/command-line/command-line-answer'
import { COMMAND_LINE } from '#/runner/command-line/command-line-definition'
import { isInstalled } from '#/runner/compose-checks/compose-checks'
import { listPending } from '#/runner/pending-list/pending-list'
import { checkProject } from '#/runner/project-check/project-check'
import { getConfigurationSchemas } from '#/runner/public-contract/public-contract'
import { setUpProject } from '#/setup/set-up-project/set-up-project'

type GivenOption = GivenWords['options'][string] | undefined

// The value of an option given once; none when it was not given
const getValue = (option: GivenOption): string | undefined =>
  typeof option === 'string' ? option : undefined

// The values of an option given once per value; none when it was not given
const listValues = (option: GivenOption): ReadonlyArray<string> =>
  typeof option === 'object' ? option : []

const answerSetup = async (
  root: string,
  configFile: string | undefined,
  allowed: ReadonlyArray<string>,
): Promise<FitnessAnswer> => {
  const setUp = await setUpProject(root, configFile, allowed)

  if ('error' in setUp) return { _tag: 'Refused', fault: setUp.error }

  return {
    _tag: 'Done',
    value: setUp,
    text: [
      ...setUp.written.map((path) => `wrote ${path}`),
      ...setUp.next.map((command) => `next: ${command}`),
    ],
  }
}

const answerReference = async (root: string, staged: boolean): Promise<FitnessAnswer> => {
  // A project set up with no recorded contract has no page to write
  if (!isInstalled('requirements/traceability/contract-reference'))
    return { _tag: 'Done', value: { written: [] }, text: ['no package records its contract'] }
  const { writeContractReferences } =
    await import('#/requirements/traceability/contract-reference/write-contract-references/write-contract-references')
  const written = writeContractReferences(root, staged)

  return {
    _tag: 'Done',
    value: { written },
    text: written.length > 0 ? written.map((path) => `wrote ${path}`) : ['no page changed'],
  }
}

/**
 * Answers one call of the command line: prints its answer and sets its exit status.
 *
 * @param words - The words after the program's name.
 * @param cwd - The folder the call starts in, the root when --root is not given.
 * @param today - The run's date, which the review reminder measures each last review against.
 * @param running - The process it runs in.
 */
export const runCommandLine = async (
  words: ReadonlyArray<string>,
  cwd: string,
  today: Temporal.PlainDate,
  running: RunningProcess,
): Promise<void> => {
  const getRoot = (options: GivenWords['options']): string =>
    resolve(cwd, getValue(options['root']) ?? '.')

  await answerCommandLine(
    COMMAND_LINE,
    words,
    {
      'project setup': async ({ options }) => {
        const configFile = getValue(options['config'])

        return answerSetup(
          getRoot(options),
          configFile === undefined ? undefined : resolve(cwd, configFile),
          listValues(options['allow-destructive']),
        )
      },
      'project check': async ({ options }) =>
        checkProject({
          root: getRoot(options),
          folders: listValues(options['scope']),
          named: getValue(options['function']),
          changed: options['changed'] === true,
          today,
        }),
      'pending list': async ({ options }) =>
        listPending({
          root: getRoot(options),
          folders: listValues(options['scope']),
          named: getValue(options['function']),
          changed: options['changed'] === true,
        }),
      'config schema': () => {
        const schemas = getConfigurationSchemas()

        return { _tag: 'Done', value: schemas, text: JSON.stringify(schemas, null, 2).split('\n') }
      },
      'reference generate': async ({ options }) =>
        answerReference(getRoot(options), options['staged'] === true),
    },
    running,
  )
}
