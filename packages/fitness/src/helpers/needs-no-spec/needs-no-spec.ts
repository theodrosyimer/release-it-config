/**
 * The tests that need no scenario, guarantee or invariant, told by where they sit and by their names
 * (prd.json fitness/requirements/traceability/specified-tests and code-without-spec): the kinds the
 * notes ask for by themselves, and the code the owner asks no spec of.
 */
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { findNamedBlock } from '#/helpers/specified-blocks/specified-blocks'

/** The folder of the project's own tools and presets, whose code needs no spec and no test. */
export const CONFIGURATION_FOLDER = 'packages/config'

// The packages that belong to no slice: the project's own tools, and the design system's two
const PACKAGES = [CONFIGURATION_FOLDER, 'packages/design-system-tokens', 'packages/ui']

// Wherever they sit: a property test, and how a screen is built inside, its store and its formatters
const ANYWHERE = /\.property\.test\.ts$|\.store\.test\.ts$|\/format-[^/]+-vm\.test\.ts$/

// Beside the contexts, in no app: the core, and the simple helpers
const CORE_OR_HELPERS = /(?:^|\/)(?:src\/core|shared\/helpers)\//

const isKind = (path: string): boolean =>
  ANYWHERE.test(path) ||
  isInScope(PACKAGES, path) ||
  (CORE_OR_HELPERS.test(path) && !path.startsWith('apps/'))

/**
 * Whether a test needs no spec: it names no block of one, and it is a property test, the test of a
 * screen's store or formatter, or a test of core/, of a simple helper, of the configuration package
 * or of the design system's packages.
 */
export const needsNoSpec = ({
  file,
  ancestors,
}: {
  readonly file: string
  readonly ancestors: ReadonlyArray<string | undefined>
}): boolean => findNamedBlock(ancestors) === undefined && isKind(file)
