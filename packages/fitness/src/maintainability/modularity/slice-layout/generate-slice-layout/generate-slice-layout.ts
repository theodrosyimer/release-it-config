/**
 * The slice layout's data, made from the owner's code-architecture note (prd.json
 * fitness/maintainability/modularity/slice-layout-data): the note is the source of truth, slice-layout.json is what
 * this makes of it, and the slice layout check reads that. The note is read, never written.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The files a slice may hold, as the note gives them. */
export type SliceLayout = {
  readonly $comment: string
  /** A file's kind after the slice's prefix, `decide.ts` of `request-booking.decide.ts`. */
  readonly fileKinds: ReadonlyArray<string>
  /** The files a slice holds under a name of their own, `prd.json`. */
  readonly fileNames: ReadonlyArray<string>
  /** The kinds named after something else than the slice: its event, its port. */
  readonly prefixExemptKinds: ReadonlyArray<string>
  /** The kinds a project holds only when it uses the owner's TDD process. */
  readonly tddKinds: ReadonlyArray<string>
  /** The folders a slice may hold. */
  readonly folders: ReadonlyArray<string>
  /** What each file requires, the rows of the note's table, in its order. */
  readonly requirements: ReadonlyArray<FileRequirement>
  /** The folders a bounded context holds at its top, `domain` of `{module}/domain/`. */
  readonly contextFolders: ReadonlyArray<string>
  /** The files a bounded context holds at its top, `glossary.json`. */
  readonly contextFileNames: ReadonlyArray<string>
  /** Each context folder's tree, by the folder's name; slices/ has its own trees. */
  readonly contextTrees: Readonly<Record<string, FolderTree>>
  /** The frontend team's package, in a project whose frontend separate teams own: option B. */
  readonly frontendPackage: FrontendPackage
}

/** The note's option B tree: the frontend package's folder, a module's tree and a screen's. */
export type FrontendPackage = {
  /** The package's source folder, from the root: `packages/frontend/src`. */
  readonly root: string
  /** A module's tree, its screens aside: the folders the context section also names. */
  readonly module: FolderTree
  /** A screen's tree: the module's folder the context section does not name. */
  readonly screen: FolderTree
}

/** A folder of the note's trees: the folders it holds, and the kinds of its files. */
export type FolderTree = {
  readonly folders: Readonly<Record<string, FolderTree>>
  /** A file's name after its first dot: `port.ts` of `listing-gateway.port.ts`, `ts` of a fold. */
  readonly kinds: ReadonlyArray<string>
}

/** Files a file requires: any one of them meets it. */
export type Requirement = {
  /** The files that meet it, as the note names them, `{slice}.reactor.ts`. */
  readonly files: ReadonlyArray<string>
  /** Where they sit: `beside` the file, in its `slice`, or the folder the note names. */
  readonly place: string
}

/** A row of the note's table: a file, as the note names it, and what it requires. */
export type FileRequirement = {
  readonly file: string
  /** The folder the note names for the file, `domain/events/`; empty when it names none. */
  readonly folder: string
  readonly requires: ReadonlyArray<Requirement>
}

const COMMENT =
  "Generated from the owner's code-architecture note by generate-slice-layout.ts: never edited by hand. The note is the source; run the generator after it changes."

const EMPTY_REASON = 'an empty read is a broken read'

const EMPTY_READ = `the note holds no slice tree: ${EMPTY_REASON}`

const NO_REQUIREMENTS = 'the note holds no requirements table: an empty read is a broken read'

const SECTION_START = '### `slices/{slice}/`'

const REQUIREMENTS_START = '## What each file requires'

const NO_CONTEXTS = 'the note holds no bounded contexts section: an empty read is a broken read'

const CONTEXTS_START = '## Bounded contexts'

// A line of a tree that names a file at its top: no branch, no indent, no comment
const TOP_FILE = /^([A-Za-z][\w.-]*)\s/

// A branch of a tree at any depth: the depth's four-character steps, then the entry's name
const BRANCH = /^((?:│ {3}| {4})*)(?:├──|└──)\s+(\S+)/

// A kind a comment names after a placeholder: ({screen}.reducer.ts)
const COMMENT_KIND = /\{[a-z-]+\}\.([a-z][a-z.-]*\.(?:ts|json|md))/g

// The folder whose own trees are the slices': the context's trees leave it to them
const SLICES_FOLDER = 'slices'

// What the note writes in backticks: a file, a folder
const CODE = /`([^`]+)`/g

// A requirement's last words naming its folder: in `infrastructure/`
const PLACE = / in `([^`]+)`$/

const FENCE = '```'

const OPTION_B_START = '### Option B'

const NO_OPTION_B = `the note holds no option B tree: ${EMPTY_REASON}`

const NO_SCREEN = `the note's option B tree gives a module no screen: ${EMPTY_REASON}`

// The package's global shared code, which the note's tree shows beside the modules
const GLOBAL_SHARED = 'shared'

// A top-level entry of a tree: the branch at the start of the line, then the entry's name
const TOP_LEVEL_ENTRY = /^(?:├──|└──)\s+(\S+)/

// A kind the note names after a placeholder, as {name}.port.ts or <file>.decisions.json
const placeholderKinds = (text: string, placeholder: string): Array<string> =>
  [...text.matchAll(new RegExp(`${placeholder}\\.([a-z][a-z.\\-]*\\.(?:ts|json|md))`, 'g'))]
    .map((match) => match[1] ?? '')
    // A slice's test kinds are its trees' (owner, 2026-12-12): a general {name}.test.ts or
    // <file>.test.ts would let any file's test into a slice
    .filter((kind) => kind !== '' && !kind.endsWith('test.ts'))

// The lines of the note's slices section: from its heading to the next heading of its level
const getSliceSection = (text: string): Array<string> => {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.startsWith(SECTION_START))

  if (start === -1) return []
  const after = lines.slice(start + 1)
  const end = after.findIndex((line) => line.startsWith('### '))

  return end === -1 ? after : after.slice(0, end)
}

// The top-level entries of each fenced tree of a section
const getTreeEntries = (section: ReadonlyArray<string>): Array<Array<string>> => {
  const trees: Array<Array<string>> = []
  let current: Array<string> | undefined

  for (const line of section) {
    if (line.startsWith(FENCE)) {
      if (current === undefined) current = []
      else {
        trees.push(current)
        current = undefined
      }
      continue
    }
    const entry = TOP_LEVEL_ENTRY.exec(line)?.[1]

    if (current !== undefined && entry !== undefined) current.push(entry)
  }

  return trees.filter((tree) => tree.length > 0)
}

// The prefix a tree's files carry: the first segment most of them share
const getPrefix = (files: ReadonlyArray<string>): string => {
  const counts = new Map<string, number>()

  for (const file of files) {
    const segment = file.substring(0, file.indexOf('.'))
    counts.set(segment, (counts.get(segment) ?? 0) + 1)
  }

  return [...counts.entries()].reduce(
    (best, entry) => (entry[1] > best[1] ? entry : best),
    ['', 0],
  )[0]
}

// What a cell of the note's table writes in backticks
const getCodes = (cell: string): Array<string> =>
  [...cell.matchAll(CODE)].map((match) => match[1] ?? '')

// One group of a row's requirements, as the note writes it between semicolons: each file its own
// requirement, or one met by any of the files it joins with "or"; beside the file unless the group
// names its slice or ends with its folder
const parseRequirementGroup = (group: string): Array<Requirement> => {
  const folder = PLACE.exec(group)?.[1]
  const files = getCodes(group).filter((code) => code !== folder)
  const place = folder ?? (group.includes("the slice's") ? 'slice' : 'beside')

  return group.includes(' or ')
    ? [{ files, place }]
    : files.map((file) => ({ files: [file], place }))
}

// A row of the table: its file, the folder it names, and its requirements
const parseRequirementRow = (row: string): FileRequirement => {
  const [fileCell = '', requiresCell = ''] = row.substring(2, row.length - 2).split(' | ')
  const [file = fileCell, folder = ''] = fileCell.startsWith('`') ? getCodes(fileCell) : []

  return {
    file,
    folder,
    requires: requiresCell.split('; ').flatMap((group) => parseRequirementGroup(group)),
  }
}

// The rows of the note's table "What each file requires", under its header and separator
const getRequirementRows = (text: string): Array<string> => {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.startsWith(REQUIREMENTS_START))

  if (start === -1) return []
  const after = lines.slice(start + 1)
  const end = after.findIndex((line) => line.startsWith('## '))

  return (end === -1 ? after : after.slice(0, end)).filter((line) => line.startsWith('| ')).slice(2)
}

// The lines of the note's bounded contexts section, from its heading to the next of its level
const getContextSection = (text: string): Array<string> => {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.startsWith(CONTEXTS_START))

  if (start === -1) return []
  const after = lines.slice(start + 1)
  const end = after.findIndex((line) => line.startsWith('## '))

  return end === -1 ? after : after.slice(0, end)
}

// What a context holds at its top: a folder for each '### `<folder>/…`' heading of the section,
// and the files the trees under a '### `<file>`' heading name at their top, as glossary.json's
const getContextEntries = (
  section: ReadonlyArray<string>,
): { folders: Array<string>; files: Array<string> } => {
  const folders: Array<string> = []
  const files: Array<string> = []
  let fileHeading = false
  let inTree = false

  for (const line of section) {
    if (line.startsWith('### ')) {
      const [name = ''] = getCodes(line)
      const slash = name.indexOf('/')
      fileHeading = slash === -1

      if (slash !== -1) folders.push(name.substring(0, slash))
      continue
    }

    if (line.startsWith(FENCE)) {
      inTree = !inTree
      continue
    }
    const file = TOP_FILE.exec(line)?.[1]

    if (fileHeading && inTree && file !== undefined) files.push(file)
  }

  return { folders, files }
}

// Distinct, in code-unit order, so the generated file is byte-stable
const toSortedSet = (values: ReadonlyArray<string>): Array<string> =>
  [...new Set(values)].sort((left, right) => (left < right ? -1 : 1))

// The kinds a tree line's comment names after a placeholder: `reducer.ts` of `({screen}.reducer.ts)`
const getCommentKinds = (line: string): Array<string> => {
  const comment = line.indexOf('#')

  return comment === -1
    ? []
    : [...line.substring(comment).matchAll(COMMENT_KIND)].map((match) => match[1] ?? '')
}

// A tree being read: its folders, and the kinds of its files in the note's order
type OpenTree = { folders: Record<string, OpenTree>; kinds: Array<string> }

// The tree as the data holds it: kinds distinct and in code-unit order, folders likewise
const closeTree = (tree: OpenTree): FolderTree => ({
  folders: Object.fromEntries(
    Object.keys(tree.folders)
      .sort((left, right) => (left < right ? -1 : 1))
      .map((name) => [name, closeTree(tree.folders[name] ?? { folders: {}, kinds: [] })]),
  ),
  kinds: toSortedSet(tree.kinds),
})

// The first fenced tree of a section's lines, below its root line: each branch a folder (its name
// ends with a slash) or a file's kind, at the depth its indent gives; none when the section holds
// no tree
const parseTree = (lines: ReadonlyArray<string>): FolderTree | undefined => {
  const start = lines.findIndex((line) => line.startsWith(FENCE))

  if (start === -1) return undefined
  const after = lines.slice(start + 1)
  const end = after.findIndex((line) => line.startsWith(FENCE))
  const root: OpenTree = { folders: {}, kinds: [] }
  // The open folder at each depth: the root at depth 0
  const open: Array<OpenTree> = [root]
  // The folder the last branch named, whose comment goes on below it; none after a file
  let commented: OpenTree | undefined

  for (const line of end === -1 ? after : after.slice(0, end)) {
    const branch = BRANCH.exec(line)

    if (branch === null) {
      commented?.kinds.push(...getCommentKinds(line))
      continue
    }
    const [, steps = '', name = ''] = branch
    const depth = steps.length / 4
    const parent = open[depth] ?? root

    if (name.endsWith('/')) {
      const folder: OpenTree = { folders: {}, kinds: getCommentKinds(line) }
      parent.folders[name.substring(0, name.length - 1)] = folder
      open[depth + 1] = folder
      commented = folder
    } else {
      parent.kinds.push(name.substring(name.indexOf('.') + 1))
      commented = undefined
    }
  }

  return closeTree(root)
}

// Each context folder's tree, by its heading in the section, but slices/ and the file headings
const getContextTrees = (section: ReadonlyArray<string>): Record<string, FolderTree> => {
  const headings = section.flatMap((line, index) => (line.startsWith('### ') ? [index] : []))

  return Object.fromEntries(
    headings.flatMap((start, position) => {
      const [name = ''] = getCodes(section[start] ?? '')
      const folder = name.substring(0, name.indexOf('/'))

      if (!name.includes('/') || folder === SLICES_FOLDER) return []
      const tree = parseTree(section.slice(start + 1, headings[position + 1] ?? section.length))

      if (tree === undefined) throw new Error(`the note gives ${folder}/ no tree: ${EMPTY_REASON}`)

      return [[folder, tree]]
    }),
  )
}

// The lines of the note's option B section, from its heading to the next heading
const getOptionBSection = (text: string): Array<string> => {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.startsWith(OPTION_B_START))

  if (start === -1) return []
  const after = lines.slice(start + 1)
  const end = after.findIndex((line) => line.startsWith('#'))

  return end === -1 ? after : after.slice(0, end)
}

// The frontend package as the option B tree gives it: its root line, the first folder of a module,
// and that module's one folder the context section does not name, its screen
const parseFrontendPackage = (
  section: ReadonlyArray<string>,
  tree: FolderTree,
  contextFolders: ReadonlyArray<string>,
): FrontendPackage => {
  const rootLine = section[section.findIndex((line) => line.startsWith(FENCE)) + 1]?.trim() ?? ''
  const [, module] =
    Object.entries(tree.folders).find(([name]) => name.split('/')[0] !== GLOBAL_SHARED) ?? []
  const [screenName, screen] =
    Object.entries(module?.folders ?? {}).find(([name]) => !contextFolders.includes(name)) ?? []

  if (module === undefined || screenName === undefined || screen === undefined)
    throw new Error(NO_SCREEN)

  return {
    root: rootLine.endsWith('/') ? rootLine.substring(0, rootLine.length - 1) : rootLine,
    module: {
      folders: Object.fromEntries(
        Object.entries(module.folders).filter(([name]) => name !== screenName),
      ),
      kinds: module.kinds,
    },
    screen,
  }
}

/**
 * Makes the slice layout from the note's text.
 *
 * @param note - The owner's code-architecture note.
 * @returns The files a slice may hold.
 * @throws When the note holds no slice tree, no requirements table, no bounded contexts section,
 *   a context folder with no tree, no option B tree, or an option B module with no screen.
 */
export const createSliceLayout = (note: string): SliceLayout => {
  const trees = getTreeEntries(getSliceSection(note))

  if (trees.length === 0) throw new Error(EMPTY_READ)
  const requirementRows = getRequirementRows(note)

  if (requirementRows.length === 0) throw new Error(NO_REQUIREMENTS)
  const contextSection = getContextSection(note)
  const contextEntries = getContextEntries(contextSection)

  if (contextEntries.folders.length === 0) throw new Error(NO_CONTEXTS)
  const contextTrees = getContextTrees(contextSection)
  const optionBSection = getOptionBSection(note)

  const optionBTree = parseTree(optionBSection)

  if (optionBTree === undefined) throw new Error(NO_OPTION_B)
  const tddKinds = toSortedSet(placeholderKinds(note, '<slice-name>'))
  const treeKinds: Array<string> = []
  const fileNames: Array<string> = []
  const folders: Array<string> = []

  for (const tree of trees) {
    const files = tree.filter((entry) => !entry.endsWith('/'))
    folders.push(
      ...tree
        .filter((entry) => entry.endsWith('/'))
        .map((entry) => entry.substring(0, entry.length - 1)),
    )
    const prefix = getPrefix(files)

    for (const file of files) {
      if (file.startsWith(`${prefix}.`)) treeKinds.push(file.substring(prefix.length + 1))
      else fileNames.push(file)
    }
  }

  return {
    $comment: COMMENT,
    fileKinds: toSortedSet([...treeKinds, ...placeholderKinds(note, '<file>')]).filter(
      (kind) => !tddKinds.includes(kind),
    ),
    fileNames: toSortedSet(fileNames),
    prefixExemptKinds: toSortedSet([
      ...placeholderKinds(note, '\\{name\\}'),
      ...placeholderKinds(note, '\\{event\\}'),
    ]),
    tddKinds,
    folders: toSortedSet(folders),
    requirements: requirementRows.map((row) => parseRequirementRow(row)),
    contextFolders: toSortedSet(contextEntries.folders),
    contextFileNames: toSortedSet(contextEntries.files),
    contextTrees,
    frontendPackage: parseFrontendPackage(optionBSection, optionBTree, contextEntries.folders),
  }
}

// `node generate-slice-layout.ts [<note path>]`: writes slice-layout.json beside the check that reads
// it, in ../slice-layout/, from the note's copy note-copies keeps in docs/ (`pnpm notes:sync` first,
// after the note changes)
if (import.meta.main) {
  const [notePath = join(import.meta.dirname, '../../../../../docs/code-architecture.md')] =
    process.argv.slice(2)
  const layout = createSliceLayout(readFileSync(notePath, 'utf8'))
  writeFileSync(
    join(import.meta.dirname, '../slice-layout/slice-layout.json'),
    `${JSON.stringify(layout, null, 2)}\n`,
  )
  process.stdout.write(`wrote slice-layout.json from ${notePath}\n`)
}
