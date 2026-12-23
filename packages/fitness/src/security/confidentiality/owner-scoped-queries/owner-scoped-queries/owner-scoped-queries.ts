/**
 * Owner-scoped queries (prd.json fitness/security/confidentiality/owner-scoped-queries; the IDOR note, Personal
 * rule; rules/code-architecture.md, OWNERSHIP): a query handler or a repository that reads,
 * changes or deletes a row of a table with an owner column filters that column in its where, so
 * no request reads or changes another owner's rows. A projector is not read: it updates a read
 * model by the event's id, with no session.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { isPersonId, toSnakeCase } from '#/helpers/personal-names/personal-names'
import type { AtRisk, CheckResult, Notice, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const OWNER_SCOPED_QUERIES_RULES = [
  'security/confidentiality/owner-scoped-queries/read-without-owner',
  'security/confidentiality/owner-scoped-queries/change-without-owner',
  'security/confidentiality/owner-scoped-queries/pending-entry-fixed',
  'security/confidentiality/owner-scoped-queries/no-source-read',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (owner-scoped-queries.decisions.json, checklist-characteristic).
 */
export const OWNER_SCOPED_QUERIES_CHARACTERISTICS_BY_RULE = {
  'security/confidentiality/owner-scoped-queries/read-without-owner': [
    'security.confidentiality',
    'security.integrity',
  ],
  'security/confidentiality/owner-scoped-queries/change-without-owner': [
    'security.integrity',
    'security.confidentiality',
  ],
  'security/confidentiality/owner-scoped-queries/pending-entry-fixed': ['security.confidentiality'],
  'security/confidentiality/owner-scoped-queries/no-source-read': ['security.confidentiality'],
} as const satisfies Record<OwnerScopedQueriesRule, AtRisk>

type OwnerScopedQueriesRule = (typeof OWNER_SCOPED_QUERIES_RULES)[number]

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const OWNER_SCOPED_QUERIES_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Queries and repositories scoped by their owner'] },
] as const

/** A source file of the project, its path from the project's root. */
export type OwnerScopedQueriesSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: OwnerScopedQueriesRule; readonly path: string }

export type OwnerScopedQueriesInput = {
  readonly sources: ReadonlyArray<OwnerScopedQueriesSource>
  readonly pending: ReadonlyArray<PendingEntry>
  /** A scoped run's folders: a source outside them only declares tables, never checked. */
  readonly scope?: ReadonlyArray<string>
}

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

const SEE_RULE =
  'IDOR implicit ownership scoping note, Personal rule; rules/code-architecture.md, OWNERSHIP'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

// Whether a column holds the id of a person whose row it is, in either spelling: Drizzle's property
// key in camelCase, or the column's own name
const isOwnerColumn = (name: string): boolean => isPersonId(toSnakeCase(name))

/** The files that read an owner's rows for a request: a query handler and a repository. */
const READER_SUFFIXES = ['.query.ts', '-repository.ts']

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<OwnerScopedQueriesRule>

// A source file parsed once, with its nodes in source order
type ParsedSource = {
  readonly path: string
  readonly file: ts.SourceFile
  readonly nodes: ReadonlyArray<ts.Node>
}

const parseSource = ({ path, text }: OwnerScopedQueriesSource): ParsedSource => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

  return { path, file, nodes: collectNodes(file) }
}

const getLine = ({ file }: ParsedSource, node: ts.Node): number =>
  file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1

// `<receiver>.<method>(…)`, a method called by name
const isMethodCall = (node: ts.Node, methods: ReadonlyArray<string>): node is MethodCall =>
  ts.isCallExpression(node) &&
  ts.isPropertyAccessExpression(node.expression) &&
  methods.includes(node.expression.name.text)

// The owner columns of each table that has one, by its name: a booking is its guest's and its host's
type OwnerTables = ReadonlyMap<string, ReadonlyArray<string>>

// The owner columns of each table a source declares, `pgTable(…)` or `<schema>.table(…)`, by the
// table's name
const getOwnerTables = (sources: ReadonlyArray<ParsedSource>): OwnerTables =>
  new Map(
    sources.flatMap(({ nodes }) =>
      nodes.flatMap((node) => {
        if (
          !ts.isVariableDeclaration(node) ||
          !ts.isIdentifier(node.name) ||
          node.initializer === undefined ||
          !ts.isCallExpression(node.initializer)
        )
          return []
        const callee = node.initializer.expression
        const isTable =
          (ts.isIdentifier(callee) && callee.text === 'pgTable') ||
          (ts.isPropertyAccessExpression(callee) && callee.name.text === 'table')
        const columns = node.initializer.arguments.find(ts.isObjectLiteralExpression)
        const ownerColumns = (columns?.properties ?? [])
          .flatMap((property) => property.name?.getText() ?? [])
          .filter(isOwnerColumn)

        return isTable && ownerColumns.length > 0 ? [[node.name.text, ownerColumns] as const] : []
      }),
    ),
  )

// The calls chained after a call: `.from(t)` → `.where(…)` → `.limit(…)`
const getChainedCalls = (call: ts.CallExpression): Array<ts.CallExpression> => {
  const { parent } = call

  if (!ts.isPropertyAccessExpression(parent) || !ts.isCallExpression(parent.parent)) return []

  return [parent.parent, ...getChainedCalls(parent.parent)]
}

// Whether a where filters an owner column of the table: `<table>.<owner column>` somewhere in it
const filtersOwner = (where: ts.Node, table: string, columns: ReadonlyArray<string>): boolean =>
  collectNodes(where).some(
    (node) =>
      ts.isPropertyAccessExpression(node) &&
      columns.includes(node.name.text) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === table,
  )

// A method called by name on a receiver, `<receiver>.<method>(…)`
type MethodCall = ts.CallExpression & { expression: ts.PropertyAccessExpression }

// A statement on an owner table: the call that names the table, the table and its owner columns
type OwnerStatement = {
  readonly call: MethodCall
  readonly table: string
  readonly columns: ReadonlyArray<string>
}

// The statements of a file that name an owner table through one of the methods
const getOwnerStatements = (
  source: ParsedSource,
  methods: ReadonlyArray<string>,
  ownerTables: OwnerTables,
): Array<OwnerStatement> =>
  source.nodes
    .filter((node) => isMethodCall(node, methods))
    .flatMap((call) => {
      const [table] = call.arguments
      const columns =
        table !== undefined && ts.isIdentifier(table) ? ownerTables.get(table.text) : undefined

      return table !== undefined && columns !== undefined
        ? [{ call, table: table.getText(), columns }]
        : []
    })

// Whether the statement's chained where filters an owner column of the table
const isScoped = ({ call, table, columns }: OwnerStatement): boolean =>
  getChainedCalls(call)
    .filter((chained) => isMethodCall(chained, ['where']))
    .some((where) => filtersOwner(where, table, columns))

// The relational reads of a file on an owner table, `db.query.<table>.findFirst | findMany(…)`
const getRelationalReads = (
  source: ParsedSource,
  ownerTables: OwnerTables,
): Array<OwnerStatement> =>
  source.nodes
    .filter((node) => isMethodCall(node, ['findFirst', 'findMany']))
    .flatMap((call) => {
      const receiver = call.expression.expression
      const columns =
        ts.isPropertyAccessExpression(receiver) &&
        ts.isPropertyAccessExpression(receiver.expression) &&
        receiver.expression.name.text === 'query'
          ? ownerTables.get(receiver.name.text)
          : undefined

      return ts.isPropertyAccessExpression(receiver) && columns !== undefined
        ? [{ call, table: receiver.name.text, columns }]
        : []
    })

// The fix of a statement that filters no owner column, naming each the table has
const getFix = ({ table, columns }: OwnerStatement): string =>
  `add ${columns.map((column) => `eq(${table}.${column}, <the session's owner id>)`).join(' or ')} to its where, beside the id`

// Whether a relational read's where filters an owner column, on the row its callback names
const isRelationalScoped = ({ call, columns }: OwnerStatement): boolean =>
  call.arguments
    .filter(ts.isObjectLiteralExpression)
    .flatMap(({ properties }) => [...properties])
    .filter(ts.isPropertyAssignment)
    .filter(({ name }) => ts.isIdentifier(name) && name.text === 'where')
    .some(({ initializer }) =>
      collectNodes(initializer).some(
        (node) => ts.isPropertyAccessExpression(node) && columns.includes(node.name.text),
      ),
    )

const isReader = (source: ParsedSource): boolean =>
  READER_SUFFIXES.some((suffix) => source.path.endsWith(suffix))

// One breach per read of an owner table, in a query handler or a repository, whose where does not
// filter its owner column
const getReadBreaches = (source: ParsedSource, ownerTables: OwnerTables): Array<Breach> =>
  isReader(source)
    ? [
        ...getOwnerStatements(source, ['from'], ownerTables).filter(
          (statement) => !isScoped(statement),
        ),
        ...getRelationalReads(source, ownerTables).filter(
          (statement) => !isRelationalScoped(statement),
        ),
      ].map((statement) => ({
        rule: 'security/confidentiality/owner-scoped-queries/read-without-owner',
        path: source.path,
        problem: `the read of ${statement.table} on line ${String(getLine(source, statement.call.expression.name))} does not filter its owner column: a requester would read another owner's rows`,
        fix: getFix(statement),
        see: SEE_RULE,
      }))
    : []

/** The file that changes or deletes an owner's rows for a request: a repository. */
const REPOSITORY_SUFFIX = '-repository.ts'

// One breach per update or delete of an owner table, in a repository, whose where does not filter
// its owner column
const getChangeBreaches = (source: ParsedSource, ownerTables: OwnerTables): Array<Breach> =>
  source.path.endsWith(REPOSITORY_SUFFIX)
    ? getOwnerStatements(source, ['update', 'delete'], ownerTables)
        .filter((statement) => !isScoped(statement))
        .map((statement) => ({
          rule: 'security/confidentiality/owner-scoped-queries/change-without-owner',
          path: source.path,
          problem: `the ${statement.call.expression.name.text} of ${statement.table} on line ${String(getLine(source, statement.call.expression.name))} does not filter its owner column: a requester would change another owner's rows`,
          fix: getFix(statement),
          see: SEE_RULE,
        }))
    : []

// What a rule reads, and what it found none of when it read nothing
type RuleTarget = {
  readonly rule: OwnerScopedQueriesRule
  readonly reads: (source: ParsedSource, ownerTables: OwnerTables) => boolean
  readonly nothingRead: string
}

// What each rule reads: the rule-targets decision
const RULE_TARGETS = [
  {
    rule: 'security/confidentiality/owner-scoped-queries/read-without-owner',
    reads: (source, ownerTables) =>
      isReader(source) &&
      (getOwnerStatements(source, ['from'], ownerTables).length > 0 ||
        getRelationalReads(source, ownerTables).length > 0),
    nothingRead: 'no query handler or repository reads a table with an owner column',
  },
  {
    rule: 'security/confidentiality/owner-scoped-queries/change-without-owner',
    reads: (source, ownerTables) =>
      source.path.endsWith(REPOSITORY_SUFFIX) &&
      getOwnerStatements(source, ['update', 'delete'], ownerTables).length > 0,
    nothingRead: 'no repository changes or deletes a row of a table with an owner column',
  },
] as const satisfies ReadonlyArray<RuleTarget>

// A rule that read nothing leaves a notice, never a failure
const listNotices = (
  sources: ReadonlyArray<ParsedSource>,
  ownerTables: OwnerTables,
): Array<Notice> =>
  RULE_TARGETS.filter(({ reads }) => !sources.some((source) => reads(source, ownerTables))).map(
    ({ rule, nothingRead }) => ({
      rule,
      path: '.',
      message: `the rule read nothing: ${nothingRead}`,
    }),
  )

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkOwnerScopedQueries = (input: OwnerScopedQueriesInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(OWNER_SCOPED_QUERIES_CHARACTERISTICS_BY_RULE, {
          rule: 'security/confidentiality/owner-scoped-queries/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }
  const parsed = input.sources.map(parseSource)
  const ownerTables = getOwnerTables(parsed)
  // The sources the run checks: every one in a full run, those in the scope in a scoped run
  const sources = parsed.filter(({ path }) => isInScope(input.scope, path))
  const breaches = sources.flatMap((source) => [
    ...getReadBreaches(source, ownerTables),
    ...getChangeBreaches(source, ownerTables),
  ])

  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  const fixed = input.pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'security/confidentiality/owner-scoped-queries/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: SEE_PENDING,
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(OWNER_SCOPED_QUERIES_CHARACTERISTICS_BY_RULE, breach),
    ),
    notices: listNotices(sources, ownerTables),
  }
}
