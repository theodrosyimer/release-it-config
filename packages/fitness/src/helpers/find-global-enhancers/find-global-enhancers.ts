/**
 * What a NestJS app registers for every route, a filter, a pipe or an interceptor, read by
 * compatibility/interoperability/problem-details-filter, security/integrity/request-validation and
 * security/confidentiality/response-schemas.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { findOptions, getOptionValue } from '#/helpers/resolve-constant/resolve-constant'

/** The two ways an app registers one: the token it provides, and the method of the app. */
export type Registration = { readonly token: string; readonly method: string }

/** One registered: where, and its class when the syntax says it. */
export type GlobalEnhancer = { readonly node: ts.Node; readonly className: string | undefined }

// The class a provider or an argument builds: the first new, or the class named alone
const getClass = (node: ts.Node): string | undefined =>
  ts.isIdentifier(node)
    ? node.text
    : collectNodes(node).find(ts.isNewExpression)?.expression.getText()

/**
 * What a file registers for every route, in source order.
 *
 * @param file - A parsed source, its parents set.
 * @param registration - APP_FILTER and useGlobalFilters, for the filters.
 */
export const findGlobalEnhancers = (
  file: ts.SourceFile,
  { token, method }: Registration,
): Array<GlobalEnhancer> =>
  collectNodes(file).flatMap((node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === method
    )
      return node.arguments.map((argument) => ({ node: argument, className: getClass(argument) }))

    if (
      !ts.isObjectLiteralExpression(node) ||
      !findOptions(node, 'provide').some((option) => getOptionValue(option).getText() === token)
    )
      return []
    const [provider] = ['useClass', 'useExisting', 'useFactory', 'useValue'].flatMap((name) =>
      findOptions(node, name),
    )

    return [{ node, className: provider && getClass(getOptionValue(provider)) }]
  })
