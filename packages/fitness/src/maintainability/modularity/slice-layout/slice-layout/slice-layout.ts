/**
 * The slice layout check (prd.json fitness/maintainability/modularity/slice-layout, slice-layout-frontend and
 * file-requirements): every file a slice holds is a kind slice-layout.json lists and carries the
 * slice's prefix, has every file the note's table requires of it, and a slice holds no folder the
 * layout does not list, nor a frontend/ the project's kind does not hold. slice-layout.json is
 * generated from the owner's code-architecture note, the source.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, posix } from 'node:path'

import { z } from 'zod'

import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import { holdsTypesAlone } from '#/helpers/holds-types-alone/holds-types-alone'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { AtRisk, CheckResult, Failure, Notice, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'
import { findContext } from '#/runner/project-contexts/project-contexts'

/**
 * Who owns the project's frontend, as the owner's code-architecture note gives it: one team end to
 * end (option A, each slice's frontend/), separate frontend and backend teams (option B, the
 * frontend in packages/frontend), or no user interface (a CLI, a library, a browser extension with
 * no page).
 */
export type Frontend = 'one-team' | 'separate-teams' | 'none'

/** What a project says of its own layout and its listed failures. */
export type SliceLayoutConfiguration = {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** Who owns the project's frontend. */
  readonly frontend: Frontend
  /** The failures the project lists until they are fixed, each its rule and its path. */
  readonly pending: ReadonlyArray<PendingEntry>
}

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: SliceLayoutRule; readonly path: string }

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const SLICE_LAYOUT_RULES = [
  'maintainability/modularity/slice-layout/no-context-read',
  'maintainability/modularity/slice-layout/no-slice-read',
  'maintainability/modularity/slice-layout/pending-entry-fixed',
  'maintainability/modularity/slice-layout/kind-no-slice-holds',
  'maintainability/modularity/slice-layout/prefix-not-carried',
  'maintainability/modularity/slice-layout/folder-no-slice-holds',
  'maintainability/modularity/slice-layout/frontend-in-a-slice',
  'maintainability/modularity/slice-layout/required-file-missing',
  'maintainability/modularity/slice-layout/folder-no-context-holds',
  'maintainability/modularity/slice-layout/screens-in-a-context',
  'maintainability/modularity/slice-layout/file-at-a-context-top',
  'maintainability/modularity/slice-layout/file-at-a-folder-top',
  'maintainability/modularity/slice-layout/folder-a-folder-does-not-hold',
  'maintainability/modularity/slice-layout/kind-a-folder-does-not-hold',
  'maintainability/modularity/slice-layout/ports-flat-past-five',
  'maintainability/modularity/slice-layout/ports-folder-five-or-fewer',
  'maintainability/modularity/slice-layout/frontend-package-missing',
  'maintainability/modularity/slice-layout/frontend-package-without-module',
  'maintainability/modularity/slice-layout/file-at-the-frontend-package-top',
  'maintainability/modularity/slice-layout/file-at-a-module-top',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (slice-layout.decisions.json, checklist-characteristic).
 */
export const SLICE_LAYOUT_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/slice-layout/no-context-read': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/no-slice-read': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/pending-entry-fixed': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/kind-no-slice-holds': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/prefix-not-carried': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/folder-no-slice-holds': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/frontend-in-a-slice': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/required-file-missing': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/folder-no-context-holds': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/screens-in-a-context': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/file-at-a-context-top': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/file-at-a-folder-top': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/folder-a-folder-does-not-hold': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-layout/kind-a-folder-does-not-hold': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-layout/ports-flat-past-five': ['maintainability.modularity'],
  'maintainability/modularity/slice-layout/ports-folder-five-or-fewer': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-layout/frontend-package-missing': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-layout/frontend-package-without-module': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-layout/file-at-the-frontend-package-top': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/slice-layout/file-at-a-module-top': ['maintainability.modularity'],
} as const satisfies Record<SliceLayoutRule, AtRisk>

type SliceLayoutRule = (typeof SLICE_LAYOUT_RULES)[number]

// A context's folder of option A's screens
const SCREENS_FOLDER = 'screens'

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_SLICE = 'code-architecture, "slices/{slice}/"'

const SEE_PREFIX = 'code-architecture, Slice Rules, "File names keep the slice prefix"'

const SEE_FRONTEND = 'code-architecture, "Which projects have a frontend" and "Option B"'

const SEE_CONTEXT = 'code-architecture, "Bounded contexts"'

const SEE_REQUIREMENTS = 'code-architecture, "What each file requires"'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_OPTION_B = 'code-architecture, "Option B"'

// The frontend package's global shared code, which no module owns, as a context home's shared/
const FRONTEND_SHARED = 'shared'

const FRONTEND_PACKAGE_FIX =
  "write the frontend team's code in packages/frontend/src/, laid out as the note's option B tree"

// The fix of a file at the top of a folder that holds none, by the folder as a failure names it
const TOP_FILE_FIX: Readonly<Record<string, string>> = {
  'contracts/': 'move it into contracts/gateway/ or contracts/events/',
  'infrastructure/': 'move it into its concern folder, infrastructure/<concern>/',
  '{module}/infrastructure/': 'move it into its concern folder, infrastructure/<concern>/',
  'screens/': 'move it into the screen it belongs to, screens/<screen>/',
}

// The fix of a folder a context folder does not hold, by the folder that holds it
const FOLDER_FIX: Readonly<Record<string, string>> = {
  'shared/': 'move its files up into shared/, which is flat',
  '{module}/shared/': 'move its files up into shared/, which is flat',
  'domain/': 'move its files flat into domain/',
  'domain/events/': 'move its files into domain/events/',
  'domain/ports/': 'move its files into domain/ports/',
}

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const SLICE_LAYOUT_INPUTS = [
  { input: "the project's contexts", emptyScenarios: ['A project with no context to read'] },
  { input: "the contexts' slices", emptyScenarios: ['Contexts with no slice'] },
  {
    input: 'the frontend package',
    emptyScenarios: [
      'No frontend package in a project whose frontend separate teams own',
      'A frontend package that holds no module',
    ],
  },
  {
    input: "the owner's note, through slice-layout.json",
    emptyScenarios: [
      'A note with no slice tree',
      'A note with no requirements table',
      'A note with no bounded contexts section',
      "A context folder's section with no tree",
      'A note with no option B tree',
      'An option B tree whose module holds no screen',
    ],
  },
  {
    input: '.tdd/tdd.json',
    emptyScenarios: ['TDD records in a project that does not use the TDD process'],
  },
  { input: 'the pending list', emptyScenarios: ['A slice laid out as the layout says'] },
] as const

// The rules that read a slice alone, which a project with no slice stops
const SLICE_RULES = [
  'maintainability/modularity/slice-layout/kind-no-slice-holds',
  'maintainability/modularity/slice-layout/prefix-not-carried',
  'maintainability/modularity/slice-layout/folder-no-slice-holds',
] as const satisfies ReadonlyArray<SliceLayoutRule>

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<SliceLayoutRule>

const createBreach = (
  rule: SliceLayoutRule,
  path: string,
  problem: string,
  see: string,
  fix?: string,
): Breach => ({ rule, path, problem, ...(fix !== undefined && { fix }), see })

// The failures of the breaches, each with the characteristics its rule puts at risk
const toFailures = (breaches: ReadonlyArray<Breach>): Array<Failure> =>
  breaches.map((breach) => createRuleFailure(SLICE_LAYOUT_CHARACTERISTICS_BY_RULE, breach))

// The fix of a missing required file: a view generated from its record, or the file written where
// the requirement puts it
const getRequirementFix = (name: string, where: string): string =>
  name.endsWith('.md')
    ? `generate ${name} from ${name.substring(0, name.length - '.md'.length)}.json`
    : `write ${name} ${where}`

// The note's section of a context folder, from the label of one of its folders
const getFolderSee = (label: string): string => {
  const top = label.substring(0, label.indexOf('/'))

  return `code-architecture, "${top === SCREENS_FOLDER ? 'screens/{screen}/' : `${top}/`}"`
}

// Whether a file or a folder of a context's folder is the context's own: where a package's src/ is
// the context, its core/, its architecture/ and the files directly in it are the package's
const belongsToContext = (context: string, path: string): boolean =>
  findContext([context], `${context}/${path}`) !== undefined

const SOURCE_EXTENSIONS = ['.ts', '.tsx']

// A folder of the note's trees: its folders, and the kinds of its files after their first dot
const folderTreeSchema = z.object({
  // A recursive Zod schema's own form: a getter (the global CLAUDE.md's one exception)
  get folders() {
    return z.record(z.string(), folderTreeSchema)
  },
  kinds: z.array(z.string().min(1)),
})

type FolderTree = z.infer<typeof folderTreeSchema>

// The data generate-slice-layout.ts makes from the owner's note
const layoutSchema = z.object({
  contextTrees: z.record(z.string(), folderTreeSchema),
  fileKinds: z.array(z.string().min(1)),
  fileNames: z.array(z.string().min(1)),
  prefixExemptKinds: z.array(z.string().min(1)),
  tddKinds: z.array(z.string().min(1)),
  folders: z.array(z.string().min(1)),
  contextFolders: z.array(z.string().min(1)).min(1),
  contextFileNames: z.array(z.string().min(1)),
  requirements: z.array(
    z.object({
      file: z.string().min(1),
      folder: z.string(),
      requires: z.array(
        z.object({ files: z.array(z.string().min(1)).min(1), place: z.string().min(1) }),
      ),
    }),
  ),
  frontendPackage: z.object({
    root: z.string().min(1),
    module: folderTreeSchema,
    screen: folderTreeSchema,
  }),
})

// A file the note's table names by a placeholder, its slice's name or the file's: {slice}, <file>
const LEADING_PLACEHOLDER = /^(?:\{[a-z-]+\}|<[a-z-]+>)/

const PLACEHOLDER = /\{[a-z-]+\}|<[a-z-]+>/g

// Where a requirement of a slice's file sits that the slice check can see: beside the file, or in
// its slice; a requirement in another folder (a port's fake in infrastructure/) is the context's
const SLICE_PLACES = ['beside', 'slice']

// The rows of the note's table that name no file but a context's folder and the repository's root,
// in the note's words
const CONTEXT_ROW = "a context's folder"

// A context's folder of its slices, which the slice check reads
const SLICES_FOLDER = 'slices'

// How the check reads a context folder against its tree, where the note's sentences say more than
// its tree: extra kinds and folders at the folder's top, and folders whose inside it leaves open
type FolderRule = {
  readonly foldersClosed: boolean
  readonly kindsChecked: boolean
  readonly extraKinds: ReadonlyArray<string>
  readonly extraFolders: Readonly<Record<string, FolderTree>>
  readonly openLabels: ReadonlyArray<string>
}

// A rule with nothing beyond the tree
const TREE_ONLY = { extraKinds: [], extraFolders: {}, openLabels: [] }

// contracts/ holds only its tree's folders and kinds; domain/ too, with its entities and value
// objects flat (ENTITIES AND VALUE OBJECTS), its ports in ports/ past five (PORT_LIMIT), and
// events/versioned/ holding deprecated old events, whose names the note does not give; shared/ is
// flat, its names free ({name}.ts); infrastructure/ holds concern folders (PORTS,
// `infrastructure/{concern}/`), the tree's being examples, and no file at its top
const FOLDER_RULES = {
  contracts: { foldersClosed: true, kindsChecked: true, ...TREE_ONLY },
  domain: {
    foldersClosed: true,
    kindsChecked: true,
    extraKinds: ['entity.ts', 'value-object.ts'],
    extraFolders: { ports: { folders: {}, kinds: ['failures.ts', 'port.ts'] } },
    openLabels: ['domain/events/versioned/'],
  },
  shared: { foldersClosed: true, kindsChecked: false, ...TREE_ONLY },
  infrastructure: { foldersClosed: false, kindsChecked: false, ...TREE_ONLY },
} as const satisfies Record<string, FolderRule>

// A screen of screens/ is read as the screen tree, every folder and kind of it
const SCREEN_RULE = {
  foldersClosed: true,
  kindsChecked: true,
  ...TREE_ONLY,
} as const satisfies FolderRule

// The note: ports move to domain/ports/ "once the module has more than five .port.ts files in
// domain/"
const PORT_LIMIT = 5

const PORT_ENDING = '.port.ts'

// The records the note's opening puts beside a file: its tests and its decisions
const RECORD_ENDINGS = ['.test.ts', '.decisions.json', '.decisions.md']

const ROOT_ROW = "the repository's root"

// The row naming a fold, in the note's words: a file flat in domain/ with no kind, as
// compare-scenarios.ts, since domain/ holds "events, folds, ports" and entities and value objects
// by their kinds
const FOLD_ROW = 'a fold in `domain/`'

const DOMAIN_FOLDER = 'domain'

// Where a fold's property test goes, and the other way out when no rule needs the fold shared
const FOLD_FIX_WHERE =
  'beside it if several slices apply it to enforce one rule; otherwise copy it into the slices that use it, its types beside the events that carry them'

// Where the types of a file that holds types alone go: the note refuses domain/types/, and a slice
// owns its parts
const TYPES_FIX =
  'declare each event several slices use in domain/events/<event>.event.ts, with the types it carries, and any other type beside the code that uses it'

// The folders of a screen a row names its files in: the rows of screens/{screen}/'s files
const SCREEN_ROW_FOLDERS = ['view-models/', 'store/']

// A file the table names by its module, as the module's event union {module}-events.ts
const MODULE_PLACEHOLDER = '{module}'

// The kinds whose file gives the slice its prefix, the first a slice holds: the check's own rule, not the note's
const PREFIX_FROM_KINDS = ['decide.ts', 'project.ts', 'react.ts', 'query.ts']

// The tdd plugin's project file: a project holding it uses the owner's TDD process
const TDD_PROJECT_FILE = '.tdd/tdd.json'

// The slice's folder that holds its frontend handler in option A
const FRONTEND_FOLDER = 'frontend'

// Why neither a slice's frontend/ nor a context's screens/ is there in a project whose frontend is
// not one team's, and the fix of each
const NO_FRONTEND = {
  'separate-teams': {
    reason: 'when separate teams own the frontend and the backend',
    frontendFix:
      "move the frontend team's code to packages/frontend/src/{module}/{screen}/handlers/",
    screensFix: 'move the screens to packages/frontend/src/{module}/{screen}/',
  },
  none: {
    reason: 'in a project with no user interface',
    frontendFix: 'remove frontend/',
    screensFix: 'remove screens/',
  },
} as const satisfies Record<
  Exclude<Frontend, 'one-team'>,
  { reason: string; frontendFix: string; screensFix: string }
>

type Layout = z.infer<typeof layoutSchema>

const readLayout = (): Layout =>
  layoutSchema.parse(
    JSON.parse(readFileSync(join(import.meta.dirname, 'slice-layout.json'), 'utf8')),
  )

// Whether a folder holds a source file at any depth
const holdsCode = (folder: string): boolean =>
  readdirSync(folder, { withFileTypes: true }).some((entry) =>
    entry.isDirectory()
      ? holdsCode(join(folder, entry.name))
      : SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension)),
  )

// The longest of the kinds a file name ends with, after its prefix and a dot; none when it ends
// with no kind
const findKind = (kinds: ReadonlyArray<string>, name: string): string | undefined =>
  kinds
    .filter((kind) => name.endsWith(`.${kind}`) && name.length > kind.length + 1)
    .toSorted((left, right) => right.length - left.length)[0]

// Two names or more as a sentence ends them: `a, b or c`
const joinWithOr = (names: ReadonlyArray<string>): string =>
  `${names.slice(0, -1).join(', ')} or ${names.slice(-1).join('')}`

// A kind an agent renames no file to: a test, an arbitrary or a record of a file of another kind
const COMPANION_KIND = /(?:^|\.)(?:test|arbitrary)\.ts$|(?:^|\.)decisions\.(?:json|md)$/

// The fix of a file of a kind no slice holds, naming the kinds it may take; none for a TDD record,
// which belongs to a project that uses the TDD process
const getKindFix = (layout: Layout, name: string): string | undefined =>
  findKind(layout.tddKinds, name) === undefined
    ? `rename it <name>.<kind>, for what it holds: ${joinWithOr(
        [...new Set([...layout.fileKinds, ...layout.prefixExemptKinds])].filter(
          (kind) => !COMPANION_KIND.test(kind),
        ),
      )}; or move its code into the file that uses it`
    : undefined

// The breaches of one slice, its path from the root; kinds are the kinds this project's slices may
// hold, the TDD records only where the project uses the TDD process
const listSliceBreaches = (
  layout: Layout,
  kinds: ReadonlyArray<string>,
  frontend: Frontend,
  root: string,
  slicePath: string,
): Array<Breach> => {
  const folderName = slicePath.substring(slicePath.lastIndexOf('/') + 1)
  const entries = readdirSync(join(root, slicePath), { withFileTypes: true })
  const folders = entries
    // A hidden folder is a tool's state, an agent's .claude/ among them, never part of the slice
    .filter(
      (entry) =>
        entry.isDirectory() && !entry.name.startsWith('.') && !layout.folders.includes(entry.name),
    )
    .map((entry) =>
      createBreach(
        'maintainability/modularity/slice-layout/folder-no-slice-holds',
        `${slicePath}/${entry.name}`,
        `a slice holds no ${entry.name}/ folder`,
        SEE_SLICE,
      ),
    )
  const frontendLines =
    frontend !== 'one-team' &&
    entries.some((entry) => entry.isDirectory() && entry.name === FRONTEND_FOLDER)
      ? [
          createBreach(
            'maintainability/modularity/slice-layout/frontend-in-a-slice',
            `${slicePath}/${FRONTEND_FOLDER}`,
            `a slice holds no ${FRONTEND_FOLDER}/ ${NO_FRONTEND[frontend].reason}`,
            SEE_FRONTEND,
            NO_FRONTEND[frontend].frontendFix,
          ),
        ]
      : []
  const files = entries
    .filter((entry) => !entry.isDirectory() && !layout.fileNames.includes(entry.name))
    .map((entry) => ({ name: entry.name, kind: findKind(kinds, entry.name) }))
  const [prefixFile] = PREFIX_FROM_KINDS.flatMap((prefixKind) =>
    files.filter(({ kind }) => kind === prefixKind),
  )
  const prefix =
    prefixFile?.kind === undefined
      ? folderName
      : prefixFile.name.substring(0, prefixFile.name.length - prefixFile.kind.length - 1)
  const fileLines = files.flatMap(({ name, kind }) => {
    if (kind === undefined)
      return [
        createBreach(
          'maintainability/modularity/slice-layout/kind-no-slice-holds',
          `${slicePath}/${name}`,
          'a slice holds no file of this kind',
          SEE_SLICE,
          getKindFix(layout, name),
        ),
      ]

    if (layout.prefixExemptKinds.includes(kind)) return []

    if (name.startsWith(`${prefix}.`) || name.startsWith(`${folderName}.`)) return []

    return [
      createBreach(
        'maintainability/modularity/slice-layout/prefix-not-carried',
        `${slicePath}/${name}`,
        `it does not carry its slice's prefix ${prefix}`,
        SEE_PREFIX,
        `rename it ${prefix}.${kind}`,
      ),
    ]
  })

  return [...fileLines, ...folders, ...frontendLines]
}

// The files a row of the note's table that names no file requires: a context's glossary, the
// root's. The row is the note's; a layout without it is a misread, never a context with no rule
const getRowRequirements = (layout: Layout, row: string): Array<string> => {
  const found = layout.requirements.find(({ file }) => file === row)

  if (found === undefined) throw new Error(`the layout holds no row for ${row}: regenerate it`)

  return found.requires.flatMap(({ files }) => files)
}

// Whether a file is a record of a file beside it, `listing.gateway.test.ts` of `listing.gateway.ts`
const isSiblingRecord = (name: string, names: ReadonlyArray<string>): boolean =>
  RECORD_ENDINGS.some(
    (ending) =>
      name.endsWith(ending) &&
      names.includes(`${name.substring(0, name.length - ending.length)}.ts`),
  )

// The breaches of one folder of a context against its tree: a folder the tree does not give where
// its folders are closed, a file where the tree gives none at that level, a kind it does not give
// where kinds are checked; label is the folder as a failure names it, `contracts/gateway/`, and
// see where its failures send their reader
const listTreeBreaches = (
  root: string,
  path: string,
  label: string,
  tree: FolderTree,
  rule: FolderRule,
  see: string,
): Array<Breach> => {
  const entries = readdirSync(join(root, path), { withFileTypes: true }).filter(
    (entry) => !entry.name.startsWith('.'),
  )
  const names = entries.filter((entry) => !entry.isDirectory()).map((entry) => entry.name)
  const folderLines = entries
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const folder = tree.folders[entry.name]

      if (rule.openLabels.includes(`${label}${entry.name}/`)) return []

      if (folder !== undefined && rule.foldersClosed)
        return listTreeBreaches(
          root,
          `${path}/${entry.name}`,
          `${label}${entry.name}/`,
          folder,
          rule,
          see,
        )

      if (folder !== undefined || !rule.foldersClosed) return []

      return [
        createBreach(
          'maintainability/modularity/slice-layout/folder-a-folder-does-not-hold',
          `${path}/${entry.name}`,
          `${label} holds no ${entry.name}/ folder`,
          see,
          FOLDER_FIX[label],
        ),
      ]
    })
  const fileLines = names.flatMap((name) => {
    if (tree.kinds.length === 0)
      return [
        createBreach(
          'maintainability/modularity/slice-layout/file-at-a-folder-top',
          `${path}/${name}`,
          `${label} holds no file at its top`,
          see,
          TOP_FILE_FIX[label],
        ),
      ]

    if (!rule.kindsChecked) return []

    if (tree.kinds.includes(name.substring(name.indexOf('.') + 1))) return []

    if (isSiblingRecord(name, names)) return []

    return [
      createBreach(
        'maintainability/modularity/slice-layout/kind-a-folder-does-not-hold',
        `${path}/${name}`,
        `${label} holds no file of this kind`,
        see,
      ),
    ]
  })

  return [...folderLines, ...fileLines]
}

// The breaches of the context folders the check reads against their trees
const listFolderBreaches = (layout: Layout, root: string, context: string): Array<Breach> =>
  Object.entries(FOLDER_RULES).flatMap(([folder, rule]) => {
    const tree = layout.contextTrees[folder]

    if (tree === undefined)
      throw new Error(`the layout holds no tree for ${folder}/: regenerate it`)

    if (!existsSync(join(root, context, folder))) return []
    const ruled = {
      folders: { ...tree.folders, ...rule.extraFolders },
      kinds: [...tree.kinds, ...rule.extraKinds],
    }

    return listTreeBreaches(
      root,
      `${context}/${folder}`,
      `${folder}/`,
      ruled,
      rule,
      getFolderSee(`${folder}/`),
    )
  })

// The file names of a folder, hidden ones aside; none when the folder is not there
const listFileNames = (folder: string): Array<string> =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => !entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
    : []

// The count of ports a folder holds flat
const countPorts = (folder: string): number =>
  listFileNames(folder).filter((name) => name.endsWith(PORT_ENDING)).length

// The breaches of domain/'s ports: more than PORT_LIMIT flat, or domain/ports/ holding no more
const listPortBreaches = (root: string, context: string): Array<Breach> => {
  const domain = `${context}/domain`
  const ports = `${domain}/ports`
  const flat = countPorts(join(root, domain))
  const moved = countPorts(join(root, ports))
  const see = getFolderSee('domain/')
  const flatLines =
    flat > PORT_LIMIT
      ? [
          createBreach(
            'maintainability/modularity/slice-layout/ports-flat-past-five',
            domain,
            `domain/ holds ${flat} ports flat, more than five`,
            see,
            'move them with their failure maps into domain/ports/, in one move that changes no behavior',
          ),
        ]
      : []
  const movedLines =
    existsSync(join(root, ports)) && moved <= PORT_LIMIT
      ? [
          createBreach(
            'maintainability/modularity/slice-layout/ports-folder-five-or-fewer',
            ports,
            `domain/ports/ holds ${moved} ports, five or fewer`,
            see,
            'move them with their failure maps back flat into domain/',
          ),
        ]
      : []

  return [...flatLines, ...movedLines]
}

// The breaches of screens/: a file at its top, and each screen read as the screen tree
const listScreenBreaches = (layout: Layout, root: string, context: string): Array<Breach> => {
  const screens = `${context}/screens`
  const tree = layout.contextTrees[SCREENS_FOLDER]

  if (tree === undefined) throw new Error(`the layout holds no tree for screens/: regenerate it`)

  if (!existsSync(join(root, screens))) return []

  return readdirSync(join(root, screens), { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .flatMap((entry) =>
      entry.isDirectory()
        ? listTreeBreaches(
            root,
            `${screens}/${entry.name}`,
            'screens/{screen}/',
            tree,
            SCREEN_RULE,
            getFolderSee('screens/{screen}/'),
          )
        : [
            createBreach(
              'maintainability/modularity/slice-layout/file-at-a-folder-top',
              `${screens}/${entry.name}`,
              'screens/ holds no file at its top',
              getFolderSee('screens/'),
              TOP_FILE_FIX['screens/'],
            ),
          ],
    )
}

// The breaches of one context's top: a folder or a file the note does not give a context, screens/
// in a project whose frontend is not one team's, and a glossary file it lacks
const listContextBreaches = (
  layout: Layout,
  project: { readonly usesTdd: boolean; readonly frontend: Frontend },
  root: string,
  context: string,
): Array<Breach> => {
  const entries = readdirSync(join(root, context), { withFileTypes: true }).filter(
    (entry) =>
      !entry.name.startsWith('.') &&
      belongsToContext(context, entry.isDirectory() ? `${entry.name}/` : entry.name),
  )
  const folderLines = entries
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      if (!layout.contextFolders.includes(entry.name))
        return [
          createBreach(
            'maintainability/modularity/slice-layout/folder-no-context-holds',
            `${context}/${entry.name}`,
            `a context holds no ${entry.name}/ folder`,
            SEE_CONTEXT,
          ),
        ]

      if (entry.name !== SCREENS_FOLDER || project.frontend === 'one-team') return []

      return [
        createBreach(
          'maintainability/modularity/slice-layout/screens-in-a-context',
          `${context}/${entry.name}`,
          `a context holds no ${SCREENS_FOLDER}/ ${NO_FRONTEND[project.frontend].reason}`,
          SEE_FRONTEND,
          NO_FRONTEND[project.frontend].screensFix,
        ),
      ]
    })
  // A chapter's prd.json sits in the context's folder, its TDD tables beside it
  const isContextFile = (name: string): boolean =>
    layout.contextFileNames.includes(name) ||
    layout.fileNames.includes(name) ||
    (project.usesTdd && layout.tddKinds.some((kind) => name.endsWith(`.${kind}`)))
  const fileLines = entries
    .filter((entry) => !entry.isDirectory() && !isContextFile(entry.name))
    .map((entry) =>
      createBreach(
        'maintainability/modularity/slice-layout/file-at-a-context-top',
        `${context}/${entry.name}`,
        'a context holds no such file at its top',
        SEE_CONTEXT,
        findKind(layout.tddKinds, entry.name) === undefined
          ? `move it into the folder of what it holds: ${joinWithOr(
              layout.contextFolders
                .filter((folder) => folder !== SCREENS_FOLDER || project.frontend === 'one-team')
                .map((folder) => (folder === SLICES_FOLDER ? `${folder}/<slice>/` : `${folder}/`)),
            )}`
          : undefined,
      ),
    )
  const glossaryLines = getRowRequirements(layout, CONTEXT_ROW)
    .filter((file) => !existsSync(join(root, context, file)))
    .map((file) =>
      createBreach(
        'maintainability/modularity/slice-layout/required-file-missing',
        context,
        `it requires ${context}/${file}, which is missing`,
        SEE_REQUIREMENTS,
        getRequirementFix(file, 'in it'),
      ),
    )

  return [
    ...folderLines,
    ...fileLines,
    ...glossaryLines,
    ...listFolderBreaches(layout, root, context),
    ...listPortBreaches(root, context),
    // screens/ in a project whose frontend is not one team's is reported above, whole
    ...(project.frontend === 'one-team' ? listScreenBreaches(layout, root, context) : []),
  ]
}

// The paths of the files under a folder, from it, hidden entries aside; none when it is not there
const listFilesUnder = (folder: string, prefix = ''): Array<string> =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => !entry.name.startsWith('.'))
        .flatMap((entry) =>
          entry.isDirectory()
            ? listFilesUnder(join(folder, entry.name), `${prefix}${entry.name}/`)
            : [`${prefix}${entry.name}`],
        )
    : []

// A row the table names by a placeholder: its file's folder, the ending after its placeholder
type PatternRow = {
  readonly folder: string
  readonly ending: string
  readonly requires: Layout['requirements'][number]['requires']
}

// The rows naming a file by a placeholder, the folder and the ending each names it by
const getPatternRows = (layout: Layout): Array<PatternRow> =>
  layout.requirements.flatMap(({ file, folder, requires }) => {
    const separator = file.lastIndexOf('/')
    const pattern = file.substring(separator + 1)
    const placeholder = LEADING_PLACEHOLDER.exec(pattern)?.[0]

    if (placeholder === undefined) return []

    return [
      {
        folder: `${folder}${file.substring(0, separator + 1)}`,
        ending: pattern.substring(placeholder.length),
        requires,
      },
    ]
  })

// The breaches of one file of a context that lacks a file its row requires: placeholders take the
// file's own name, {module} the context's; beside means its folder, a folder of the table's means
// anywhere under that folder of the context
const listFileRequirementBreaches = (
  root: string,
  context: string,
  path: string,
  named: string,
  requires: PatternRow['requires'],
  besideWhere = 'beside it',
): Array<Breach> => {
  const folder = path.substring(0, path.lastIndexOf('/'))
  const module = context.substring(context.lastIndexOf('/') + 1)

  return requires.flatMap(({ files, place }) => {
    const names = files.map((file) =>
      file.replaceAll(MODULE_PLACEHOLDER, module).replaceAll(PLACEHOLDER, named),
    )

    if (place === 'beside' || place === 'slice') {
      const paths = names.map((name) => `${folder}/${name.substring(name.lastIndexOf('/') + 1)}`)

      return paths.some((required) => existsSync(join(root, required)))
        ? []
        : [
            createBreach(
              'maintainability/modularity/slice-layout/required-file-missing',
              path,
              `it requires ${paths.join(' or ')}, which is missing`,
              SEE_REQUIREMENTS,
              getRequirementFix(
                names.map((name) => name.substring(name.lastIndexOf('/') + 1)).join(' or '),
                besideWhere,
              ),
            ),
          ]
    }
    const under = listFilesUnder(join(root, context, place)).map((file) =>
      file.substring(file.lastIndexOf('/') + 1),
    )
    const where = `${names.join(' or ')} in ${context}/${place}`

    return names.some((name) => under.includes(name))
      ? []
      : [
          createBreach(
            'maintainability/modularity/slice-layout/required-file-missing',
            path,
            `it requires ${where}, which is missing`,
            SEE_REQUIREMENTS,
            `write ${where}, beside the port's real adapter`,
          ),
        ]
  })
}

// The row that names a file: of the rows whose folder holds it and whose ending ends its name, the
// one with the longest ending (listing-gateway.port.ts is the gateway port's, not any port's)
const findRow = (
  rows: ReadonlyArray<PatternRow>,
  folder: string,
  name: string,
): { row: PatternRow; named: string } | undefined => {
  const row = rows
    .filter(
      (candidate) =>
        candidate.folder === folder &&
        name.endsWith(candidate.ending) &&
        name.length > candidate.ending.length,
    )
    .toSorted((left, right) => right.ending.length - left.ending.length)[0]

  return row === undefined
    ? undefined
    : { row, named: name.substring(0, name.length - row.ending.length) }
}

// The breaches of a context's files, outside its slices, that lack a file the table requires of
// them: a file the table names by its folder or none, a screen's files by their screen's folders, a
// fold of domain/; and of a slice's port, its fake or stub in infrastructure/, the part of its row
// the slice check leaves
const listContextRequirementBreaches = (
  layout: Layout,
  root: string,
  context: string,
  slicePaths: ReadonlyArray<string>,
): Array<Breach> => {
  const rows = getPatternRows(layout)
  const files = listFilesUnder(join(root, context)).filter(
    (file) =>
      belongsToContext(context, file) &&
      !file.startsWith(`${SLICES_FOLDER}/`) &&
      !file.startsWith(`${SCREENS_FOLDER}/`),
  )
  const fileLines = files.flatMap((file) => {
    const separator = file.lastIndexOf('/')
    const folder = file.substring(0, separator + 1)
    const name = file.substring(separator + 1)
    // A row with no folder names its file wherever it sits outside slices and screens
    const found = findRow(rows, folder, name) ?? findRow(rows, '', name)

    return found === undefined
      ? []
      : listFileRequirementBreaches(
          root,
          context,
          `${context}/${file}`,
          found.named,
          found.row.requires,
        )
  })
  getRowRequirements(layout, FOLD_ROW)
  const foldRequires = layout.requirements.find(({ file }) => file === FOLD_ROW)?.requires ?? []
  // A fold lacking its property test has two ways out, the note's: a fold several slices apply to
  // enforce one rule is shared and tested; any other is copied into its slices (Slice Rules, "Share
  // a fold or copy it"), its types beside the events that carry them (domain/types/ refused)
  const foldLines = listFileNames(join(root, context, DOMAIN_FOLDER))
    .filter((name) => name.indexOf('.') === name.lastIndexOf('.'))
    .flatMap((name) => {
      const path = `${context}/${DOMAIN_FOLDER}/${name}`

      // A file of types alone folds nothing: a property test would have nothing to call
      return holdsTypesAlone(readFileSync(join(root, path), 'utf8'))
        ? [
            createBreach(
              'maintainability/modularity/slice-layout/kind-a-folder-does-not-hold',
              path,
              `${DOMAIN_FOLDER}/ holds no file of types alone`,
              getFolderSee(`${DOMAIN_FOLDER}/`),
              TYPES_FIX,
            ),
          ]
        : listFileRequirementBreaches(
            root,
            context,
            path,
            name.substring(0, name.lastIndexOf('.')),
            foldRequires,
            FOLD_FIX_WHERE,
          )
    })
  const screenLines = listFilesUnder(join(root, context, SCREENS_FOLDER)).flatMap((file) => {
    const screenEnd = file.indexOf('/')
    const inScreen = file.substring(screenEnd + 1)
    const separator = inScreen.lastIndexOf('/')
    const folder = inScreen.substring(0, separator + 1)

    if (!SCREEN_ROW_FOLDERS.includes(folder)) return []
    const found = findRow(rows, folder, inScreen.substring(separator + 1))

    return found === undefined
      ? []
      : listFileRequirementBreaches(
          root,
          context,
          `${context}/${SCREENS_FOLDER}/${file}`,
          found.named,
          found.row.requires,
        )
  })
  // A slice's port: its fake or stub in infrastructure/, the place the slice check leaves
  const slicePortLines = slicePaths.flatMap((slicePath) =>
    [slicePath, `${slicePath}/${FRONTEND_FOLDER}`].flatMap((folder) =>
      listFileNames(join(root, folder)).flatMap((name) => {
        const found = findRow(rows, '', name)

        return found === undefined || !name.endsWith(PORT_ENDING)
          ? []
          : listFileRequirementBreaches(
              root,
              context,
              `${folder}/${name}`,
              found.named,
              found.row.requires.filter(({ place }) => !SLICE_PLACES.includes(place)),
            )
      }),
    ),
  )

  return [...fileLines, ...foldLines, ...screenLines, ...slicePortLines]
}

// Of the two tests the note gives a query, the one it asks for when the query reads its view's table;
// the other is a live model's, whose slice holds no table
const TABLE_KIND = '.table.ts'
const TABLE_QUERY_TEST = '.query.integration.test.ts'

// The files that meet a requirement of a slice's file: any one the note joins with "or", but a query
// whose slice holds its view's table, which only its integration test meets
const narrowToTable = (
  paths: ReadonlyArray<string>,
  holdsTable: boolean,
): ReadonlyArray<string> => {
  const onTable = paths.filter((path) => path.endsWith(TABLE_QUERY_TEST))

  return holdsTable && onTable.length > 0 ? onTable : paths
}

// The breaches of one slice's files that lack a file the note's table requires of them. A row
// applies to a slice's file when it names the file by a placeholder in the slice or its
// frontend/, and its TDD records only where the project uses the TDD process; of its
// requirements, those beside the file or in its slice, which a slice shows
const listRequirementBreaches = (
  layout: Layout,
  usesTdd: boolean,
  root: string,
  slicePath: string,
): Array<Breach> =>
  layout.requirements.flatMap(({ file, folder, requires }) => {
    const separator = file.lastIndexOf('/')
    const fileFolder = file.substring(0, separator + 1)
    const pattern = file.substring(separator + 1)
    const placeholder = LEADING_PLACEHOLDER.exec(pattern)?.[0]

    if (folder !== '' || placeholder === undefined) return []

    if (fileFolder !== '' && fileFolder !== `${FRONTEND_FOLDER}/`) return []
    const ending = pattern.substring(placeholder.length)

    if (!usesTdd && layout.tddKinds.some((kind) => `.${kind}` === ending)) return []

    return listFileNames(join(root, slicePath, fileFolder))
      .filter((name) => name.endsWith(ending) && name.length > ending.length)
      .flatMap((name) => {
        const named = name.substring(0, name.length - ending.length)
        const holdsTable = existsSync(join(root, slicePath, `${named}${TABLE_KIND}`))

        return requires
          .filter(({ place }) => SLICE_PLACES.includes(place))
          .map(({ files, place }) => ({
            paths: narrowToTable(
              files.map((required) => required.replaceAll(PLACEHOLDER, named)),
              holdsTable,
            ),
            place,
          }))
          .filter(({ paths }) => !paths.some((path) => existsSync(join(root, slicePath, path))))
          .map(({ paths, place }) =>
            createBreach(
              'maintainability/modularity/slice-layout/required-file-missing',
              `${slicePath}/${fileFolder}${name}`,
              `it requires ${paths.map((path) => `${slicePath}/${path}`).join(' or ')}, which is missing`,
              SEE_REQUIREMENTS,
              getRequirementFix(
                paths.map((path) => path.substring(path.lastIndexOf('/') + 1)).join(' or '),
                place === 'slice' ? 'in its slice' : 'beside it',
              ),
            ),
          )
      })
  })

// A screen of the frontend package is read as the screen's tree, every folder and kind of it, but
// handlers/, whose files the check does not judge by kind: a frontend-only pure function sits
// beside its handler under a name of its own (FRONTEND RULES)
const FRONTEND_SCREEN_RULE = {
  foldersClosed: true,
  kindsChecked: true,
  ...TREE_ONLY,
  openLabels: ['{module}/{screen}/handlers/'],
} as const satisfies FolderRule

// The folder of an option A slice whose files the table's frontend/ rows name, and an option B
// screen's folder those rows apply to
const FRONTEND_ROWS_FOLDER = `${FRONTEND_FOLDER}/`

const HANDLERS_FOLDER = 'handlers'

// The slices of a context, their paths from the root; none when it holds no slices/
const listSlicePaths = (root: string, context: string): Array<string> => {
  const slices = join(root, context, SLICES_FOLDER)

  return existsSync(slices)
    ? readdirSync(slices, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${context}/${SLICES_FOLDER}/${entry.name}`)
    : []
}

// The breaches of an option B screen's handlers that lack a file the table's frontend/ rows require
// of them: beside them in handlers/, and in its slice, which in option B is a slice of the context
// of the module's name (packages/modules keeps the slices' DTOs)
const listHandlerRequirementBreaches = (
  layout: Layout,
  root: string,
  contexts: ReadonlyArray<string>,
  modulePath: string,
  screenPath: string,
): Array<Breach> => {
  const rows = getPatternRows(layout).filter(({ folder }) => folder === FRONTEND_ROWS_FOLDER)
  const handlers = `${screenPath}/${HANDLERS_FOLDER}`
  const slicePaths = contexts
    .filter((context) => posix.basename(context) === posix.basename(modulePath))
    .flatMap((context) => listSlicePaths(root, context))

  return listFileNames(join(root, handlers)).flatMap((name) => {
    const found = findRow(rows, FRONTEND_ROWS_FOLDER, name)

    if (found === undefined) return []
    const path = `${handlers}/${name}`
    const sliceLines = found.row.requires
      .filter(({ place }) => place === 'slice')
      .flatMap(({ files }) => {
        const names = files.map((file) => file.replaceAll(PLACEHOLDER, found.named))
        const held = slicePaths.some((slicePath) =>
          names.some((required) => existsSync(join(root, slicePath, required))),
        )

        return held
          ? []
          : [
              createBreach(
                'maintainability/modularity/slice-layout/required-file-missing',
                path,
                `it requires ${names.join(' or ')} in a slice of ${contexts.join(' or ')}, which is missing`,
                SEE_REQUIREMENTS,
                `write ${names.join(' or ')} in the slice whose socket event it is`,
              ),
            ]
      })

    return [
      ...listFileRequirementBreaches(
        root,
        modulePath,
        path,
        found.named,
        found.row.requires.filter(({ place }) => place === 'beside'),
      ),
      ...sliceLines,
    ]
  })
}

// The breaches of an option B screen's files the table's screen rows name, view-models/ and
// store/, that lack a file their row requires, as an option A screen's
const listScreenRowBreaches = (
  layout: Layout,
  root: string,
  modulePath: string,
  screenPath: string,
): Array<Breach> => {
  const rows = getPatternRows(layout)

  return SCREEN_ROW_FOLDERS.flatMap((folder) =>
    listFileNames(join(root, screenPath, folder)).flatMap((name) => {
      const found = findRow(rows, folder, name)

      return found === undefined
        ? []
        : listFileRequirementBreaches(
            root,
            modulePath,
            `${screenPath}/${folder}${name}`,
            found.named,
            found.row.requires,
          )
    }),
  )
}

// The breaches of one module of the frontend package, its path from the root: a file at its top,
// and each folder that is no folder of the module's tree read as a screen
const listFrontendModuleBreaches = (
  layout: Layout,
  root: string,
  contexts: ReadonlyArray<string>,
  modulePath: string,
): Array<Breach> => {
  const entries = readdirSync(join(root, modulePath), { withFileTypes: true }).filter(
    (entry) => !entry.name.startsWith('.'),
  )
  const fileLines = entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) =>
      createBreach(
        'maintainability/modularity/slice-layout/file-at-a-module-top',
        `${modulePath}/${entry.name}`,
        '{module}/ holds no file at its top',
        SEE_OPTION_B,
        'move it into the screen it belongs to, or into {module}/shared/ if several screens use it',
      ),
    )
  // A module's own folders, infrastructure/ and shared/, keep the rules of a context's of one name
  const folderLines = entries
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const tree = layout.frontendPackage.module.folders[entry.name]
      const rule = Object.entries(FOLDER_RULES).find(([name]) => name === entry.name)?.[1]

      return tree === undefined || rule === undefined
        ? []
        : listTreeBreaches(
            root,
            `${modulePath}/${entry.name}`,
            `{module}/${entry.name}/`,
            tree,
            rule,
            SEE_OPTION_B,
          )
    })
  const screenLines = entries
    .filter(
      (entry) =>
        entry.isDirectory() && layout.frontendPackage.module.folders[entry.name] === undefined,
    )
    .flatMap((entry) => [
      ...listTreeBreaches(
        root,
        `${modulePath}/${entry.name}`,
        '{module}/{screen}/',
        layout.frontendPackage.screen,
        FRONTEND_SCREEN_RULE,
        SEE_OPTION_B,
      ),
      ...listHandlerRequirementBreaches(
        layout,
        root,
        contexts,
        modulePath,
        `${modulePath}/${entry.name}`,
      ),
      ...listScreenRowBreaches(layout, root, modulePath, `${modulePath}/${entry.name}`),
    ])

  return [...fileLines, ...folderLines, ...screenLines]
}

// The modules of the frontend package, their paths from the root: each folder of the package other
// than its shared code, when it holds code; none when the package is not there
const listFrontendModules = (root: string, packageRoot: string): Array<string> =>
  existsSync(join(root, packageRoot))
    ? readdirSync(join(root, packageRoot), { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isDirectory() &&
            !entry.name.startsWith('.') &&
            entry.name !== FRONTEND_SHARED &&
            holdsCode(join(root, packageRoot, entry.name)),
        )
        .map((entry) => `${packageRoot}/${entry.name}`)
    : []

// The folders of a folder, their paths from the root, hidden ones aside
const listFolders = (root: string, folder: string): Array<string> =>
  readdirSync(join(root, folder), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => `${folder}/${entry.name}`)

// What a rule read in the run, and what it found none of when it read nothing
type RuleRead = { readonly targets: ReadonlyArray<string>; readonly reason: string }

// The notices of the rules that read nothing in a run that read contexts (decision rule-targets):
// each rule's targets are the folders it examines, in the order SLICE_LAYOUT_RULES lists the rules.
// The rules whose own job is an empty read, and the pending list's, leave none
const listEmptyRuleNotices = (
  layout: Layout,
  root: string,
  frontend: Frontend,
  contextPaths: ReadonlyArray<string>,
  slicePaths: ReadonlyArray<string>,
): Array<Notice> => {
  const isOneTeam = frontend === 'one-team'
  const isSeparateTeams = frontend === 'separate-teams'
  const holding = (folder: string): Array<string> =>
    contextPaths
      .map((context) => `${context}/${folder}`)
      .filter((path) => existsSync(join(root, path)))
  const contracts = holding('contracts')
  const domain = holding(DOMAIN_FOLDER)
  const infrastructure = holding('infrastructure')
  const shared = holding('shared')
  // screens/ is read against its tree only in a project one team owns
  const screens = isOneTeam ? holding(SCREENS_FOLDER) : []
  const modules = isSeparateTeams ? listFrontendModules(root, layout.frontendPackage.root) : []
  const moduleFolders = modules.flatMap((module) => listFolders(root, module))
  const isNamed = (path: string, name: string): boolean => path.endsWith(`/${name}`)
  const moduleScreens = moduleFolders.filter(
    (path) =>
      !Object.keys(layout.frontendPackage.module.folders).some((name) => isNamed(path, name)),
  )
  const moduleInfrastructure = moduleFolders.filter((path) => isNamed(path, 'infrastructure'))
  const moduleShared = moduleFolders.filter((path) => isNamed(path, FRONTEND_SHARED))
  // What a folder rule found none of: the context folders it reads, and in option B the module's
  const describeNone = (folders: ReadonlyArray<string>, moduleFolder: string): string =>
    `no context holds ${joinWithOr([...folders, ...(isOneTeam ? [`${SCREENS_FOLDER}/`] : [])])}${
      isSeparateTeams ? `, and no frontend module holds ${moduleFolder}` : ''
    }`
  const oneTeamReason = "the project's frontend is one team's"
  const packageReason = "the project's frontend is not separate teams'"
  const reads: Partial<Record<SliceLayoutRule, RuleRead>> = {
    'maintainability/modularity/slice-layout/frontend-in-a-slice': {
      targets: isOneTeam ? [] : slicePaths,
      reason: oneTeamReason,
    },
    'maintainability/modularity/slice-layout/screens-in-a-context': {
      targets: isOneTeam ? [] : contextPaths,
      reason: oneTeamReason,
    },
    'maintainability/modularity/slice-layout/file-at-a-folder-top': {
      targets: [
        ...contracts,
        ...infrastructure,
        ...screens,
        ...moduleScreens,
        ...moduleInfrastructure,
      ],
      reason: describeNone(['contracts/', 'infrastructure/'], 'a screen or infrastructure/'),
    },
    'maintainability/modularity/slice-layout/folder-a-folder-does-not-hold': {
      targets: [...contracts, ...domain, ...shared, ...screens, ...moduleScreens, ...moduleShared],
      reason: describeNone(['contracts/', 'domain/', 'shared/'], 'a screen or shared/'),
    },
    'maintainability/modularity/slice-layout/kind-a-folder-does-not-hold': {
      targets: [...contracts, ...domain, ...screens, ...moduleScreens],
      reason: describeNone(['contracts/', 'domain/'], 'a screen'),
    },
    'maintainability/modularity/slice-layout/ports-flat-past-five': {
      targets: domain,
      reason: 'no context holds domain/',
    },
    'maintainability/modularity/slice-layout/ports-folder-five-or-fewer': {
      targets: domain,
      reason: 'no context holds domain/',
    },
    // In option B a package with no module is already a failure, which says more than a notice
    ...(!isSeparateTeams && {
      'maintainability/modularity/slice-layout/file-at-the-frontend-package-top': {
        targets: [],
        reason: packageReason,
      },
      'maintainability/modularity/slice-layout/file-at-a-module-top': {
        targets: [],
        reason: packageReason,
      },
    }),
  }

  return SLICE_LAYOUT_RULES.flatMap((rule) => {
    const read = reads[rule]

    return read === undefined || read.targets.length > 0
      ? []
      : [{ rule, path: '.', message: `the rule read nothing: ${read.reason}` }]
  })
}

// The breaches of the frontend team's package, in a project whose frontend separate teams own:
// the package the note's option B tree roots, which the check must read
const listFrontendPackageBreaches = (
  layout: Layout,
  root: string,
  contexts: ReadonlyArray<string>,
): Array<Breach> => {
  const packageRoot = layout.frontendPackage.root

  if (!existsSync(join(root, packageRoot)))
    return [
      createBreach(
        'maintainability/modularity/slice-layout/frontend-package-missing',
        packageRoot,
        'the frontend package does not exist: the check read no frontend module',
        SEE_OPTION_B,
        FRONTEND_PACKAGE_FIX,
      ),
    ]

  const entries = readdirSync(join(root, packageRoot), { withFileTypes: true }).filter(
    (entry) => !entry.name.startsWith('.'),
  )
  const modules = listFrontendModules(root, packageRoot)

  if (modules.length === 0)
    return [
      createBreach(
        'maintainability/modularity/slice-layout/frontend-package-without-module',
        packageRoot,
        'the frontend package holds no module with code: the check read no frontend module',
        SEE_OPTION_B,
        FRONTEND_PACKAGE_FIX,
      ),
    ]

  const fileLines = entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) =>
      createBreach(
        'maintainability/modularity/slice-layout/file-at-the-frontend-package-top',
        `${packageRoot}/${entry.name}`,
        'the frontend package holds no file at its top',
        SEE_OPTION_B,
        `move it into the module it belongs to, ${packageRoot}/{module}/`,
      ),
    )

  return [
    ...fileLines,
    ...modules.flatMap((modulePath) =>
      listFrontendModuleBreaches(layout, root, contexts, modulePath),
    ),
  ]
}

/**
 * The slice layout check.
 *
 * @param root - The workspace's root folder.
 * @param configuration - The project's contexts, who owns its frontend and its pending
 *   list.
 * @returns One failure per breach, each its characteristic, rule, path, problem, fix when one is
 *   known, and where to look, none when every context is laid out as the note says but the listed
 *   paths; and one notice per rule that read nothing in a run that read contexts.
 */
export const checkSliceLayout = (
  root: string,
  configuration: SliceLayoutConfiguration,
  scope?: ReadonlyArray<string>,
): CheckResult => {
  const { contexts, frontend, pending } = configuration

  // A scoped run reads the contexts under its folders alone
  const contextPaths = contexts.filter((context) => isInScope(scope, context))

  // A check given no context reads nothing: it would pass every run unseen
  if (contextPaths.length === 0)
    return {
      failures: toFailures([
        createBreach(
          'maintainability/modularity/slice-layout/no-context-read',
          '.',
          'the check read no context',
          SEE_EMPTY,
          'remove the override that gives it the package',
        ),
      ]),
      notices: [],
    }
  const layout = readLayout()
  const usesTdd = existsSync(join(root, TDD_PROJECT_FILE))
  const kinds = [
    ...layout.fileKinds,
    ...layout.prefixExemptKinds,
    ...(usesTdd ? layout.tddKinds : []),
  ]
  const slicePaths = contextPaths.flatMap((context) => {
    const slices = join(root, context, 'slices')

    return existsSync(slices)
      ? readdirSync(slices, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => `${context}/slices/${entry.name}`)
      : []
  })

  // Having no slice stops the rules that read a slice alone: the others judge the contexts
  const noSlice =
    slicePaths.length > 0
      ? undefined
      : createBreach(
          'maintainability/modularity/slice-layout/no-slice-read',
          '.',
          'the check read no slice: no context holds a folder under slices/',
          SEE_CONTEXT,
          "lay each feature out in its context's slices/<slice>/",
        )
  const contextLines = contextPaths.flatMap((context) =>
    listContextBreaches(layout, { usesTdd, frontend }, root, context),
  )
  // The root's glossary holds the words every context shares: a project with contexts has one
  const rootLines = getRowRequirements(layout, ROOT_ROW)
    .filter((file) => !existsSync(join(root, file)))
    .map((file) =>
      createBreach(
        'maintainability/modularity/slice-layout/required-file-missing',
        '.',
        `it requires ${file}, which is missing`,
        SEE_REQUIREMENTS,
        getRequirementFix(file, 'in it'),
      ),
    )
  const sliceLines = slicePaths.flatMap((slicePath) => {
    const layoutLines = listSliceBreaches(layout, kinds, frontend, root, slicePath)
    // A file already reported for its kind or its prefix gets no more failures: the partners its
    // wrong name asks for would only repeat that fault
    const isReported = (breach: Breach): boolean =>
      layoutLines.some((reported) => reported.path === breach.path)

    return [
      ...layoutLines,
      ...listRequirementBreaches(layout, usesTdd, root, slicePath).filter(
        (breach) => !isReported(breach),
      ),
    ]
  })
  // A file already reported for its kind or its place gets no requirement failure either
  const layoutLines = [...contextLines, ...sliceLines]
  const contextRequirementLines = contextPaths
    .flatMap((context) =>
      listContextRequirementBreaches(
        layout,
        root,
        context,
        slicePaths.filter((slicePath) => slicePath.startsWith(`${context}/${SLICES_FOLDER}/`)),
      ),
    )
    .filter((breach) => !layoutLines.some((reported) => reported.path === breach.path))
  const frontendPackageLines =
    frontend === 'separate-teams' ? listFrontendPackageBreaches(layout, root, contexts) : []
  // Every breach of the run, the empty read included, goes through the pending list
  const breaches = [
    ...(noSlice === undefined ? [] : [noSlice]),
    ...rootLines,
    ...layoutLines,
    ...contextRequirementLines,
    ...frontendPackageLines,
  ]
  const applied = applyPendingList(
    toFailures(breaches),
    pending,
    (path) =>
      createRuleFailure(SLICE_LAYOUT_CHARACTERISTICS_BY_RULE, {
        rule: 'maintainability/modularity/slice-layout/pending-entry-fixed',
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: SEE_PENDING,
      }),
    noSlice === undefined ? [] : SLICE_RULES.map((rule) => ({ rule, path: '.', by: noSlice })),
  )

  return {
    failures: applied.failures,
    notices: [
      ...applied.notices,
      ...listEmptyRuleNotices(layout, root, frontend, contextPaths, slicePaths),
    ],
  }
}
