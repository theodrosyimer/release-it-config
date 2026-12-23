/**
 * The Emmett processors a source starts, read by the functions that check what they are given
 * (reliability/recoverability/processor-start and processor-checkpoints).
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'

const EMMETT = '@event-driven-io/emmett'

// Whether a file imports an Emmett package
const importsEmmett = (file: ts.SourceFile): boolean =>
  file.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text.startsWith(EMMETT),
  )

/**
 * The calls that start a processor in a file that imports an Emmett package.
 *
 * @param file - A parsed source.
 * @param isProcessor - Whether a call's last name is a processor's (`reactor` in consumer.reactor).
 */
export const findProcessorCalls = (
  file: ts.SourceFile,
  isProcessor: (name: string) => boolean,
): Array<ts.CallExpression> =>
  importsEmmett(file)
    ? collectNodes(file)
        .filter(ts.isCallExpression)
        .filter(({ expression }) =>
          isProcessor(
            (ts.isPropertyAccessExpression(expression) ? expression.name : expression).getText(
              file,
            ),
          ),
        )
    : []
