/**
 * The command line's words (prd.json fitness/runner/command-line): its commands, a noun then a verb,
 * the options each takes and the faults they answer, defined once. `runCommandLine` reads a call's
 * words with it, and the recorded contract holds it, so the program and its contract reference
 * cannot say different things.
 */
import { defineCommandLine } from '@thyi/command-line'

/** The faults the commands answer, beside every command line's `usage` and `unexpected`. */
export const FAULTS = {
  'fitness-broken': {
    problem:
      'A key function failed, a function could not run, or one the project needs is not installed: `failures` holds each.',
    fix: 'the fix of each failure, or, where it has none, what its `see` says',
  },
  'configuration-missing': {
    problem: 'The project holds no `fitness.config.json`.',
    fix: "node <fitness's checkout>/src/runner/command-line/command-line.cli.ts project setup --root <this project>",
  },
  'configuration-invalid': {
    problem:
      'The configuration, the one the project holds or the file `--config` names, breaks its schema: `failures` holds one per field.',
    fix: 'correct the field each failure names',
  },
  'unknown-function': {
    problem: '`--function` names no function fitness ships.',
    fix: 'one of the functions the error names',
  },
  'scope-missing': {
    problem: 'A folder `--scope` names holds no file of the project.',
    fix: "give --scope a folder of the project, from the project's root",
  },
  'configuration-file-missing': {
    problem: 'The file `--config` names does not exist.',
    fix: 'give --config the path of an existing JSON file',
  },
  'dependencies-missing': {
    problem: "The project's root holds no `node_modules`, which the setup reads.",
    fix: 'run pnpm install, then the setup again',
  },
  'destructive-action': {
    problem:
      'The setup would replace a file or a folder it did not write: it writes nothing, and `paths` names each.',
    fix: "the same command with --allow-destructive <path>, once per path the error names, on the owner's yes",
  },
} as const

/** The code of a fault this command line declares. */
export type FaultCode = keyof typeof FAULTS

export const COMMAND_LINE = defineCommandLine({
  program: 'fitness',
  options: {
    root: {
      value: 'folder',
      description: "The project's root; the folder the call starts in when it is not given.",
    },
    scope: {
      value: 'folder',
      repeated: true,
      description:
        "A scoped run of that folder, from the project's root, once per folder: never the project's verdict.",
    },
    changed: {
      description:
        "A scoped run of the folders the work tree's changes against `HEAD` need, beside any `--scope`.",
    },
    function: {
      value: 'function',
      description:
        'A scoped run of one function, `<characteristic>/<subcharacteristic>/<function>`.',
    },
    config: {
      value: 'file',
      description:
        "A JSON file of the project's values, `fitness.config.json`'s fields, read only when the project holds none; without it they are derived from its packages.",
    },
    'allow-destructive': {
      value: 'path',
      repeated: true,
      description:
        "Once per path a `destructive-action` error named: lets the setup replace it, on the owner's word.",
    },
    staged: {
      description:
        "The pre-commit hook's form: it writes the pages only when the staged change touches a record, a page or `packages/fitness`, then stages every page.",
    },
  },
  commands: {
    'project setup': {
      options: ['root', 'config', 'allow-destructive'],
      writes: 'project-files',
      description:
        "Run from fitness's checkout: writes into the project what it runs the functions with, the copy in `packages/fitness`, its place in the workspace, the configuration once, the pending lists, the skill and the settings that guard the copy, and answers `{ written, next }`, the paths and the commands to run in their order. Refuses to replace what it did not write, unless `--allow-destructive` names it.",
    },
    'project check': {
      options: ['root', 'scope', 'changed', 'function'],
      writes: 'nothing',
      description:
        'Runs every function wherever it applies and answers the run (`runResult`) when it passes, the failures of relevant functions in it; the error `fitness-broken`, with its failures and its notices, when it does not.',
    },
    'pending list': {
      options: ['root', 'scope', 'changed', 'function'],
      writes: 'nothing',
      description:
        'Runs every function wherever it applies, on the whole project, and answers the listed failures, `{ total, byFunction, entries }`: how many still fail, how many of each function, and each, `{ rule, path, characteristic, problem, fix, see }`, by path, then rule; with them `fixed`, the entries that no longer fail, and `notRead`, those of a function that applies to no package or of a rule another failure stopped, each `{ rule, path }`, when there are any. `--function` keeps those of one function, `--scope` those of a folder, and `--changed` those of the files the work tree changes, beside any `--scope`. Answers the error `fitness-broken`, never a part of the lists, when a list cannot be read or a function cannot run.',
    },
    'config schema': {
      writes: 'nothing',
      description:
        'Answers `{ configuration, runResult }`: the JSON Schema of `fitness.config.json`, and that of what `project check` answers when it passes.',
    },
    'reference generate': {
      options: ['root', 'staged'],
      writes: 'project-files',
      description:
        'Writes the contract reference of each package that records its contract, from its record alone, and answers `{ written }`, each page it changed.',
    },
  },
  faults: FAULTS,
})
