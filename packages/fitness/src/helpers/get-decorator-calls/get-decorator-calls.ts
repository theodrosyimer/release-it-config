/** The decorators of a class, a method or a parameter, read by the functions that judge a NestJS app. */
import * as ts from 'typescript'

/** A decorator called: its name, its arguments, and where. */
export type DecoratorCall = {
  readonly name: string
  readonly arguments: ReadonlyArray<ts.Expression>
  readonly node: ts.Decorator
}

/**
 * The decorators a node carries, each called by its name: `@Body({ schema })`.
 *
 * @param node - A class, a method or a parameter; any other node carries none.
 */
export const getDecoratorCalls = (node: ts.Node): Array<DecoratorCall> =>
  (ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : []).flatMap((decorator) =>
    ts.isCallExpression(decorator.expression) && ts.isIdentifier(decorator.expression.expression)
      ? [
          {
            name: decorator.expression.expression.text,
            arguments: decorator.expression.arguments,
            node: decorator,
          },
        ]
      : [],
  )
