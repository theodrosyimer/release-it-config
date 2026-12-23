/**
 * The purity property a fold's property test holds (the property-based testing note, §5.2 for
 * evolve, §5.3 for project): read by security/integrity/project-purity and
 * security/integrity/evolve-purity, each fold's module beside its {name}.property.test.ts.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'

/** A source file of the project, its path from the project's root. */
export type PuritySource = { readonly path: string; readonly text: string }

/** What a fold's purity property is: its module's suffix, the property's name and the fold's. */
export type PurityProperty = {
  readonly moduleSuffix: string
  readonly property: string
  readonly fold: string
}

/** A fold whose property test holds no purity property: its module, and where the property goes. */
export type MissingProperty = { readonly module: string; readonly propertyTest: string }

// The property test beside a fold's module: request-booking.evolve.ts → request-booking.evolve.property.test.ts
const getPropertyTestPath = (module: string): string =>
  `${module.substring(0, module.length - '.ts'.length)}.property.test.ts`

// A call whose first argument names the property: it('…', …), it.prop([…])('…', …)
const findPropertyCall = (text: string, property: string): ts.CallExpression | undefined =>
  collectNodes(ts.createSourceFile('property.test.ts', text, ts.ScriptTarget.Latest, true))
    .filter(ts.isCallExpression)
    .find(
      ({ arguments: [name] }) =>
        name !== undefined && ts.isStringLiteralLike(name) && name.text === property,
    )

/**
 * The folds whose property test holds no purity property.
 *
 * @param sources - The project's sources.
 * @param purity - The fold's module suffix and its purity property's name.
 */
export const findMissingProperties = (
  sources: ReadonlyArray<PuritySource>,
  { moduleSuffix, property }: PurityProperty,
): Array<MissingProperty> =>
  sources
    .filter(({ path }) => path.endsWith(moduleSuffix))
    .map(({ path }) => ({ module: path, propertyTest: getPropertyTestPath(path) }))
    .filter(({ propertyTest }) => {
      const test = sources.find(({ path }) => path === propertyTest)

      return test === undefined || findPropertyCall(test.text, property) === undefined
    })

// Whether a property calls the fold with what deepFreeze returned: project(deepFreeze(readModel), event)
const isFrozen = (call: ts.CallExpression, fold: string): boolean =>
  collectNodes(call)
    .filter(ts.isCallExpression)
    .some(
      ({ expression, arguments: [input] }) =>
        ts.isIdentifier(expression) &&
        expression.text === fold &&
        input !== undefined &&
        ts.isCallExpression(input) &&
        ts.isIdentifier(input.expression) &&
        input.expression.text === 'deepFreeze',
    )

/**
 * The property tests whose purity property gives the fold an input deepFreeze did not freeze.
 *
 * @param sources - The project's sources.
 * @param purity - The fold's module suffix, its purity property's name and the fold's.
 */
export const findUnfrozenProperties = (
  sources: ReadonlyArray<PuritySource>,
  { moduleSuffix, property, fold }: PurityProperty,
): Array<string> =>
  sources
    .filter(({ path }) => path.endsWith(moduleSuffix))
    .map(({ path }) => getPropertyTestPath(path))
    .filter((propertyTest) => {
      const test = sources.find(({ path }) => path === propertyTest)
      const call = test === undefined ? undefined : findPropertyCall(test.text, property)

      return call !== undefined && !isFrozen(call, fold)
    })
