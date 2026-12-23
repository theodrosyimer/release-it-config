/** Whether a source stores its events in KurrentDB, whose guarantees are not emmett-postgresql's. */
import * as ts from 'typescript'

const KURRENTDB = /^(?:@event-driven-io\/emmett-esdb|@eventstore\/|@kurrent\/)/

/** Whether a source imports a client of KurrentDB, or Emmett's store of it. */
export const readsKurrentDb = (file: ts.SourceFile): boolean =>
  file.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      KURRENTDB.test(statement.moduleSpecifier.text),
  )
