/**
 * Contract boundary (prd.json fitness/maintainability/modularity/contract-boundary): a package's contract
 * reaches none of its domain, slices, shared code or adapters, its entry exports none of the first three,
 * and its inside reaches no adapter, so the inside changes with no consumer's code changing.
 */
import { posix } from 'node:path'

import { isTestCode } from '#/helpers/is-test-code/is-test-code'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listImports } from '#/helpers/list-imports/list-imports'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'
import { findContext, getContextHomes } from '#/runner/project-contexts/project-contexts'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const CONTRACT_BOUNDARY_RULES = [
  'maintainability/modularity/contract-boundary/contract-reaches-internals',
  'maintainability/modularity/contract-boundary/entry-reaches-inside',
  'maintainability/modularity/contract-boundary/inner-code-reaches-adapter',
  'maintainability/modularity/contract-boundary/pending-entry-fixed',
  'maintainability/modularity/contract-boundary/no-source-file-read',
] as const

type ContractBoundaryRule = (typeof CONTRACT_BOUNDARY_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (contract-boundary.decisions.json, checklist-characteristic).
 */
export const CONTRACT_BOUNDARY_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/contract-boundary/contract-reaches-internals': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/contract-boundary/entry-reaches-inside': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/contract-boundary/inner-code-reaches-adapter': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/contract-boundary/pending-entry-fixed': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/contract-boundary/no-source-file-read': [
    'maintainability.modularity',
  ],
} as const satisfies Record<ContractBoundaryRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const CONTRACT_BOUNDARY_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface ContractBoundaryInput extends JudgedInput<ContractBoundaryRule> {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
  /** Every file of the project, from its root: they tell the port an adapter sits beside. */
  readonly files: ReadonlyArray<string>
}

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'contract-reaches-internals': 'no context holds a contracts/',
  'entry-reaches-inside': 'no package has an entry',
  'inner-code-reaches-adapter': 'no context holds a domain/, a slice or a shared/',
} as const

type ContentRule = keyof typeof NOTHING_READ

// Where a failure of the contract sends its reader: the rule that states it
const SEE_CONTRACT = 'rules/package-contract-and-its-reference.md'

// Where a failure of the inside does: the note's section that states the rule
const SEE_PORTS = 'code-architecture, PORTS'

// The folders of a context that hold how it works
const INNER_LAYERS = ['domain', 'slices', 'shared']

// What a contract reaches none of: how the context works, and its adapters
const INTERNAL_LAYERS = [...INNER_LAYERS, 'infrastructure']

// The folder of its context a file sits in, domain/ or contracts/ for one; none outside a context
const getLayer = (contexts: ReadonlyArray<string>, path: string): string => {
  const context = findContext(contexts, path)
  const [layer = ''] = context === undefined ? [] : path.substring(context.length + 1).split('/')

  return layer
}

// The gateway's implementation and its mappings, which connect the contract to the inside
const GATEWAY_CODE = /\/contracts\/gateway\/(?:[^/]+\.gateway|map-to-[^/]+)(?:\.ts)?$/

// What a slice takes from its context's infrastructure/ by the layout: a table is declared on the
// context's schema, and a socket subscription writes a collection's record
const TAKEN_BY_LAYOUT = [
  { importer: /\/slices\/[^/]+\/[^/]+\.table\.ts$/, target: /\/infrastructure\/db\/[^/]+-schema$/ },
  {
    importer: /\/slices\/[^/]+\/frontend\/[^/]+\.socket-subscription\.ts$/,
    target: /\/infrastructure\/frontend\/collections\/[^/]+\.record$/,
  },
]

const isTakenByLayout = (path: string, target: string): boolean =>
  TAKEN_BY_LAYOUT.some((taken) => taken.importer.test(path) && taken.target.test(target))

const PORT_FILE = '.port.ts'

// The suffix of a file one platform loads
const PLATFORM = /\.(?:native|web)$/

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { contexts, packages, files }: ContractBoundaryInput,
): Judgement<ContentRule> => {
  const code = sources.filter(({ path }) => !isTestCode(path))

  const getImports = (source: JudgedFile) => {
    const own = findContext(contexts, source.path)

    return listImports(source, packages).map((imported) => ({
      ...imported,
      path: source.path,
      // A context's reach into another's folders is context independence's to report
      layer:
        own === undefined || own === findContext(contexts, imported.target)
          ? getLayer(contexts, imported.target)
          : '',
    }))
  }
  const homes = getContextHomes(contexts)
  // The folders of the ports and adapters no context owns
  const sharedFolders = homes.flatMap((home) => [`${home}/core/`, `${home}/shared/infrastructure/`])

  // An adapter there, known by its path alone: <name>.adapter.ts; <technology>-<port>.ts beside its
  // port; in a folder that holds no port, <technology>-<folder>.ts
  const isAdapter = (target: string): boolean => {
    if (!sharedFolders.some((shared) => target.startsWith(shared))) return false

    if (target.endsWith('.adapter')) return true
    const folder = posix.dirname(target)
    const ports = files
      .filter((path) => path.endsWith(PORT_FILE) && posix.dirname(path) === folder)
      .map((path) => posix.basename(path, PORT_FILE))

    return (ports.length > 0 ? ports : [posix.basename(folder)]).some((name) =>
      target.replace(PLATFORM, '').endsWith(`-${name}`),
    )
  }
  const entryPaths = packages.map(({ path }) => posix.join(path, 'src/index.ts'))
  const entries = code.filter(({ path }) => entryPaths.includes(path))
  const exports = entries.flatMap(getImports)
  // A port of core/ is the contract's once the entry exports it: a consumer fills it
  const isExportedPort = (path: string): boolean =>
    path.endsWith(PORT_FILE) &&
    homes.some((home) => path.startsWith(`${home}/core/`)) &&
    exports.some(({ target }) => `${target}.ts` === path)
  const contracts = code.filter(
    ({ path }) =>
      (getLayer(contexts, path) === 'contracts' && !GATEWAY_CODE.test(path)) ||
      isExportedPort(path),
  )
  const inner = code.filter(({ path }) => INNER_LAYERS.includes(getLayer(contexts, path)))

  return {
    breaches: [
      ...contracts
        .flatMap(getImports)
        .filter(
          ({ layer, target }) =>
            INTERNAL_LAYERS.includes(layer) || GATEWAY_CODE.test(target) || isAdapter(target),
        )
        .map(({ path, line, module }) => ({
          rule: 'contract-reaches-internals' as const,
          path,
          problem: `line ${String(line)} imports ${module}, inside the package: what a consumer compiles against changes with it`,
          fix: 'give the contract its own type, or move the import to the gateway that implements it',
          see: SEE_CONTRACT,
        })),
      ...exports
        .filter(({ layer }) => INNER_LAYERS.includes(layer))
        .map(({ path, line, module }) => ({
          rule: 'entry-reaches-inside' as const,
          path,
          problem: `line ${String(line)} exports ${module}, inside the package: a consumer depends on what the package may change freely`,
          fix: 'export what the consumer needs from contracts/',
          see: SEE_CONTRACT,
        })),
      ...inner
        .flatMap(getImports)
        .filter(
          ({ path, layer, target }) =>
            (layer === 'infrastructure' && !isTakenByLayout(path, target)) ||
            GATEWAY_CODE.test(target) ||
            isAdapter(target),
        )
        .map(({ path, line, module }) => ({
          rule: 'inner-code-reaches-adapter' as const,
          path,
          problem: `line ${String(line)} imports ${module}, an adapter: the inside depends on how it is connected`,
          fix: 'depend on a port, which the adapter implements',
          see: SEE_PORTS,
        })),
    ],
    unread: [
      ...(code.some(({ path }) => getLayer(contexts, path) === 'contracts')
        ? []
        : (['contract-reaches-internals'] as const)),
      ...(entries.length > 0 ? [] : (['entry-reaches-inside'] as const)),
      ...(inner.length > 0 ? [] : (['inner-code-reaches-adapter'] as const)),
    ],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkContractBoundary = (input: ContractBoundaryInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/contract-boundary',
      characteristicsByRule: CONTRACT_BOUNDARY_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-file-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
