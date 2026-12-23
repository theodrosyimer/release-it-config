/** What an OpenTelemetry Collector's configuration asks PostgreSQL. */
import { LineCounter, isMap, isScalar, isSeq, parseDocument } from 'yaml'
import type { YAMLMap } from 'yaml'

type YamlFile = { readonly path: string; readonly text: string }

/** A query a sql_query receiver runs, and the line its text starts on. */
export type CollectorQuery = { readonly path: string; readonly line: number; readonly sql: string }

// The receiver that runs queries, its deprecated name too
const SQL_QUERY = /^sql_?query(?:\/|$)/

const POSTGRESQL = /^postgresql(?:\/|$)/

type Receiver = { readonly name: string; readonly options: YAMLMap | undefined }

// The receivers a file declares; none for a file that is no collector's configuration
const readReceivers = (text: string, lineCounter: LineCounter): Array<Receiver> => {
  if (!/^receivers:/m.test(text)) return []
  const receivers = parseDocument(text, { lineCounter }).get('receivers')

  if (!isMap(receivers)) return []

  return receivers.items.flatMap(({ key, value }) =>
    isScalar(key) && typeof key.value === 'string'
      ? [{ name: key.value, options: isMap(value) ? value : undefined }]
      : [],
  )
}

/** The receivers of a configuration that read a PostgreSQL server, by their names. */
export const listPostgresReceivers = ({ text }: YamlFile): Array<string> =>
  readReceivers(text, new LineCounter())
    .filter(
      ({ name, options }) =>
        POSTGRESQL.test(name) || (SQL_QUERY.test(name) && options?.get('driver') === 'postgres'),
    )
    .map(({ name }) => name)

/** The queries the sql_query receivers of a configuration run. */
export const readCollectorQueries = ({ path, text }: YamlFile): Array<CollectorQuery> => {
  const lineCounter = new LineCounter()

  return readReceivers(text, lineCounter)
    .filter(({ name }) => SQL_QUERY.test(name))
    .flatMap(({ options }) => {
      const queries = options?.get('queries')

      return isSeq(queries) ? queries.items : []
    })
    .flatMap((query) => {
      const sql = isMap(query) ? query.get('sql', true) : undefined

      return isScalar(sql) && typeof sql.value === 'string'
        ? [{ path, line: lineCounter.linePos(sql.range?.[0] ?? 0).line, sql: sql.value }]
        : []
    })
}
