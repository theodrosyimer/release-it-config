/**
 * The modules a source of TypeScript or JavaScript loads, from the record oxc's parser keeps of the
 * module: no syntax tree reaches JavaScript but for a form the record leaves out, so a function follows
 * the imports of every file of a project at the cost of one scan of each. A check run scans a file once,
 * whatever functions ask for its modules.
 */
import { Visitor, parseSync } from 'oxc-parser'
import type { ParseResult } from 'oxc-parser'

import { createRunMemory } from '#/helpers/run-memory/run-memory'

/** A module a source names in an import, an export … from, an import() or a require(). */
export type LoadedModule = {
  /** The module as the source writes it. */
  readonly specifier: string
  /** Whether the statement names types alone: a run erases it and never loads the module. */
  readonly isType: boolean
  /** Whether the statement gives the module's names again: an export … from. */
  readonly isReexport: boolean
  /** The line the statement starts on, the first line 1. */
  readonly line: number
}

type Statement = Omit<LoadedModule, 'line'> & { readonly start: number }

// A form the record leaves out: import('./a').Saved, a type; import a = require('./a'); require('./a');
// and export {} from './a'. A text that holds none is never walked
const LEFT_OUT = /\b(?:import|require)\s*\(|\bexport\s*(?:type\s*)?\{\s*\}\s*from\b/

// A statement that binds nothing loads the module for what it does
const namesTypesAlone = (entries: ReadonlyArray<{ readonly isType: boolean }>): boolean =>
  entries.length > 0 && entries.every(({ isType }) => isType)

const listRecorded = (
  { staticImports, staticExports, dynamicImports }: ParseResult['module'],
  text: string,
): Array<Statement> => [
  ...staticImports.map(({ entries, moduleRequest, start }) => ({
    specifier: moduleRequest.value,
    isType: namesTypesAlone(entries),
    isReexport: false,
    start,
  })),
  ...staticExports.flatMap(({ entries, start, end }) => {
    // The record groups a name imported, then exported by a statement of its own, under its import
    const [specifier] = entries
      .filter((entry) => entry.start >= start && entry.start < end)
      .flatMap(({ moduleRequest }) => moduleRequest?.value ?? [])

    return specifier === undefined
      ? []
      : [{ specifier, isType: namesTypesAlone(entries), isReexport: true, start }]
  }),
  // The record gives the place of what import() loads: a string, or an expression no text tells
  ...dynamicImports.flatMap(({ moduleRequest, start }) => {
    const written = text.substring(moduleRequest.start, moduleRequest.end)
    const specifier = /^(['"`])([^'"`$]+)\1$/.exec(written)?.[2]

    return specifier === undefined ? [] : [{ specifier, isType: false, isReexport: false, start }]
  }),
]

const listLeftOut = (program: ParseResult['program']): Array<Statement> => {
  const found: Array<Statement> = []

  new Visitor({
    TSImportType: ({ source, start }) => {
      found.push({ specifier: source.value, isType: true, isReexport: false, start })
    },
    TSImportEqualsDeclaration: ({ moduleReference, importKind, start }) => {
      if (moduleReference.type === 'TSExternalModuleReference')
        found.push({
          specifier: moduleReference.expression.value,
          isType: importKind === 'type',
          isReexport: false,
          start,
        })
    },
    CallExpression: ({ callee, arguments: [specifier], start }) => {
      if (
        callee.type === 'Identifier' &&
        callee.name === 'require' &&
        specifier?.type === 'Literal' &&
        typeof specifier.value === 'string'
      )
        found.push({ specifier: specifier.value, isType: false, isReexport: false, start })
    },
    ExportNamedDeclaration: ({ source, specifiers, exportKind, start }) => {
      if (source !== null && specifiers.length === 0)
        found.push({
          specifier: source.value,
          isType: exportKind === 'type',
          isReexport: true,
          start,
        })
    },
  }).visit(program)

  return found
}

// What the check run in progress scanned so far, by the file's path
const remember = createRunMemory<ReadonlyArray<LoadedModule>>()

/**
 * The modules a source imports, re-exports, requires or loads with import(), in their order, those of a
 * statement that names types alone among them, and marked.
 *
 * @param path - The source's path, whose extension says its language.
 * @param text - Its text.
 */
export const listLoadedModules = (path: string, text: string): ReadonlyArray<LoadedModule> =>
  remember(path, () => {
    const parsed = parseSync(path, text)

    return [
      ...listRecorded(parsed.module, text),
      ...(LEFT_OUT.test(text) ? listLeftOut(parsed.program) : []),
    ]
      .toSorted((first, second) => first.start - second.start)
      .map(({ start, ...module }) => ({
        ...module,
        line: text.substring(0, start).split('\n').length,
      }))
  })
