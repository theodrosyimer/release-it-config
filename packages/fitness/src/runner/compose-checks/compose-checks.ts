/**
 * A project's checks, composed from its configuration (prd.json fitness/runner/compose-checks):
 * one Check per function fitness ships, of the tier the function's decisions record, each reading
 * its inputs when it runs — the workspace's sources and its pending list for the functions that
 * take them as data.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { declaresXState } from '#/helpers/declares-xstate/declares-xstate'
import { getSlice } from '#/helpers/get-slice/get-slice'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { declaresOpenSourceLicence } from '#/helpers/open-source-licence/open-source-licence'
import {
  declares,
  declaresEmmett,
  declaresExports,
  declaresFastCheck,
  declaresLicence,
  declaresNest,
  declaresNodeRange,
  holdsFile,
  holdsScript,
  queriesPostgres,
  runsMutationTests,
} from '#/helpers/package-facts/package-facts'
import { publishesEntries } from '#/helpers/published-entries/published-entries'
import { shipsCommandLine } from '#/helpers/read-command-lines/read-command-lines'
import { readPackageManifests } from '#/helpers/read-package-manifests/read-package-manifests'
import { holdsSql } from '#/helpers/read-texts/read-texts'
import { readVitestProjects } from '#/helpers/read-vitest-projects/read-vitest-projects'
import { readVitestTests } from '#/helpers/read-vitest-tests/read-vitest-tests'
import {
  RECORD_PATH,
  readWorkspacePackages,
} from '#/helpers/read-workspace-packages/read-workspace-packages'
import { isStrykerConfiguration } from '#/helpers/stryker-files/stryker-files'
import type { Check, CheckResult, Package, PackageManifest } from '#/runner/check/check'
import type { FitnessConfig, FunctionName } from '#/runner/fitness-config/fitness-config'
import { FUNCTION_NAMES, getPendingListPath } from '#/runner/fitness-config/fitness-config'
import { listFiles, readFiles, readManifestFiles } from '#/runner/read-files/read-files'
import { readPendingList } from '#/runner/read-pending-list/read-pending-list'
import type { PendingEntry } from '#/runner/read-pending-list/read-pending-list'
import { readSources } from '#/runner/read-sources/read-sources'
import type { Source } from '#/runner/read-sources/read-sources'

// The functions' source folder: this checkout's, or a project's copy, which holds the ones it needs
const SOURCE_FOLDER = join(import.meta.dirname, '../..')

/**
 * Whether the fitness that runs holds a function: every one in its own checkout, those the project
 * needed at its last setup in a project's copy.
 */
export const isInstalled = (name: FunctionName): boolean => existsSync(join(SOURCE_FOLDER, name))

// Whether a package holds a slice of a context home
const holdsSlice =
  (contextHomes: ReadonlyArray<string>) =>
  ({ files }: Package): boolean =>
    files.some((path) => getSlice(contextHomes, path) !== undefined)

// A Drizzle table's declaration: pgTable(…), or a schema's .table(…)
const TABLE_DECLARATION = /\b(?:pgTable|\.table)\(/

// A package of a modular monolith: a workspace's member, never a single package's root, at `.`,
// which holds no bounded context
const isWorkspaceMember = ({ path }: PackageManifest): boolean => path !== '.'

// A function as the runner runs it: its tier (its decisions' checklist-tier) and its run
type Composed = Pick<Check, 'tier' | 'appliesTo' | 'run'>

// A function's result with its pending list's own failures before its own
const withListFailures = (
  listFailures: CheckResult['failures'],
  { failures, notices }: CheckResult,
): CheckResult => ({ failures: [...listFailures, ...failures], notices })

// A function that takes the workspace's sources in the scope and its pending list as data
const fromSources =
  <Name extends FunctionName, Rule extends `${Name}/${string}`>(
    name: Name,
    // The function, loaded when it runs: a copy may hold only the ones its project needs
    load: () => Promise<{
      readonly rules: ReadonlyArray<Rule>
      readonly check: (
        input: {
          sources: ReadonlyArray<Source>
          pending: ReadonlyArray<PendingEntry<Rule>>
          scope?: ReadonlyArray<string>
        },
        root: string,
      ) => CheckResult | Promise<CheckResult>
    }>,
    scope: ReadonlyArray<string> | undefined,
    // A source outside the scope the function reads to resolve a rule, never to check it: known
    // by its path, it is read alone; known by its text, every source is read to find it
    resolves: {
      readonly byPath?: (path: string) => boolean
      readonly byText?: (text: string) => boolean
    } = {},
    // The files the function judges: the workspace's TypeScript sources, or others
    readJudged: (root: string, includes: (path: string) => boolean) => Array<Source> = readSources,
  ) =>
  async (root: string): Promise<CheckResult> => {
    const { rules, check } = await load()
    const list = readPendingList(root, getPendingListPath(name), name, rules)

    return withListFailures(
      list.failures,
      await check(
        {
          sources: readJudged(
            root,
            (path) =>
              isInScope(scope, path) ||
              resolves.byText !== undefined ||
              (resolves.byPath?.(path) ?? false),
          ).filter(
            ({ path, text }) =>
              isInScope(scope, path) ||
              (resolves.byPath?.(path) ?? false) ||
              (resolves.byText?.(text) ?? false),
          ),
          pending: list.entries,
          ...(scope !== undefined && { scope }),
        },
        root,
      ),
    )
  }

// Every function a configuration can name, composed from the values it gives
const getComposed = (
  config: FitnessConfig,
  scope: ReadonlyArray<string> | undefined,
): Record<FunctionName, Composed> => ({
  'maintainability/modularity/slice-layout': {
    tier: 'key',
    appliesTo: isWorkspaceMember,
    run: async (root) => {
      const { SLICE_LAYOUT_RULES, checkSliceLayout } =
        await import('#/maintainability/modularity/slice-layout/slice-layout/slice-layout')
      const name = 'maintainability/modularity/slice-layout'
      const list = readPendingList(root, getPendingListPath(name), name, SLICE_LAYOUT_RULES)

      return withListFailures(
        list.failures,
        checkSliceLayout(
          root,
          { contextHomes: config.contextHomes, frontend: config.frontend, pending: list.entries },
          scope,
        ),
      )
    },
  },
  'maintainability/modularity/cohesion': {
    tier: 'relevant',
    appliesTo: isWorkspaceMember,
    run: async (root) => {
      const { COHESION_RULES, checkCohesion } =
        await import('#/maintainability/modularity/cohesion/cohesion/cohesion')
      const name = 'maintainability/modularity/cohesion'
      const list = readPendingList(root, getPendingListPath(name), name, COHESION_RULES)

      return withListFailures(
        list.failures,
        checkCohesion(root, { contextHomes: config.contextHomes, pending: list.entries }, scope),
      )
    },
  },
  'maintainability/modularity/workspace-architecture': {
    tier: 'key',
    appliesTo: isWorkspaceMember,
    run: async (root) => {
      const { WORKSPACE_ARCHITECTURE_RULES, checkWorkspaceArchitecture } =
        await import('#/maintainability/modularity/workspace-architecture/workspace-architecture/workspace-architecture')
      const name = 'maintainability/modularity/workspace-architecture'
      const list = readPendingList(
        root,
        getPendingListPath(name),
        name,
        WORKSPACE_ARCHITECTURE_RULES,
      )

      return withListFailures(
        list.failures,
        await checkWorkspaceArchitecture(
          root,
          {
            contextHomes: config.contextHomes,
            compositionRoot: config.compositionRoot,
            layeringRecord: config.layeringRecord,
            pending: list.entries,
          },
          scope,
        ),
      )
    },
  },
  'maintainability/modularity/package-contract': {
    tier: 'key',
    run: async (root) => {
      const { PACKAGE_CONTRACT_RULES, checkPackageContract } =
        await import('#/maintainability/modularity/package-contract/package-contract/package-contract')
      const name = 'maintainability/modularity/package-contract'
      const list = readPendingList(root, getPendingListPath(name), name, PACKAGE_CONTRACT_RULES)

      return withListFailures(
        list.failures,
        checkPackageContract(
          readWorkspacePackages(root).filter(({ path }) => isInScope(scope, path)),
          list.entries,
        ),
      )
    },
  },
  'maintainability/analysability/naming': {
    tier: 'relevant',
    run: fromSources(
      'maintainability/analysability/naming',
      async () => {
        const { NAMING_RULES, checkNaming } =
          await import('#/maintainability/analysability/naming/naming-rules/naming-rules')

        return { rules: NAMING_RULES, check: checkNaming }
      },
      scope,
    ),
  },
  'requirements/traceability/test-names': {
    tier: 'key',
    appliesTo: holdsFile('/prd.json'),
    run: async (root) => {
      const { TEST_NAMES_RULES, checkTestNames } =
        await import('#/requirements/traceability/test-names/test-names/test-names')
      const name = 'requirements/traceability/test-names'
      const list = readPendingList(root, getPendingListPath(name), name, TEST_NAMES_RULES)

      return withListFailures(
        list.failures,
        checkTestNames(root, (reading) => readVitestTests(root, reading), list.entries, scope),
      )
    },
  },
  'requirements/traceability/contract-reference': {
    tier: 'key',
    appliesTo: holdsFile(`/${RECORD_PATH}`),
    run: async (root) => {
      const { CONTRACT_REFERENCE_RULES, checkContractReference } =
        await import('#/requirements/traceability/contract-reference/contract-reference/contract-reference')
      const name = 'requirements/traceability/contract-reference'
      const list = readPendingList(root, getPendingListPath(name), name, CONTRACT_REFERENCE_RULES)

      return withListFailures(list.failures, checkContractReference(root, list.entries, scope))
    },
  },
  'security/authenticity/session-identity': {
    tier: 'key',
    // The input schemas it reads sit in the modules' package, the NestJS app in another
    appliesTo: (_applied, packages) => packages.some(declaresNest),
    run: fromSources(
      'security/authenticity/session-identity',
      async () => {
        const { SESSION_IDENTITY_RULES, checkSessionIdentity } =
          await import('#/security/authenticity/session-identity/session-identity/session-identity')

        return { rules: SESSION_IDENTITY_RULES, check: checkSessionIdentity }
      },
      scope,
      // The brand the setup writes into each context home's core/types
      {
        byPath: (path) =>
          config.contextHomes.some((home) => path.startsWith(`${home}/core/types/`)),
      },
    ),
  },
  'security/confidentiality/owner-scoped-queries': {
    tier: 'key',
    appliesTo: holdsFile('.query.ts', '-repository.ts'),
    run: fromSources(
      'security/confidentiality/owner-scoped-queries',
      async () => {
        const { OWNER_SCOPED_QUERIES_RULES, checkOwnerScopedQueries } =
          await import('#/security/confidentiality/owner-scoped-queries/owner-scoped-queries/owner-scoped-queries')

        return { rules: OWNER_SCOPED_QUERIES_RULES, check: checkOwnerScopedQueries }
      },
      scope,
      // A file that declares a table, which tells the owner tables apart
      { byText: (text) => TABLE_DECLARATION.test(text) },
    ),
  },
  'maintainability/analysability/decorated-handlers': {
    tier: 'relevant',
    appliesTo: declaresNest,
    run: fromSources(
      'maintainability/analysability/decorated-handlers',
      async () => {
        const { DECORATED_HANDLERS_RULES, checkDecoratedHandlers } =
          await import('#/maintainability/analysability/decorated-handlers/decorated-handlers/decorated-handlers')

        return { rules: DECORATED_HANDLERS_RULES, check: checkDecoratedHandlers }
      },
      scope,
    ),
  },
  'delivery/verification/stryker-sandbox-removal': {
    tier: 'relevant',
    appliesTo: runsMutationTests,
    run: async (root) => {
      const { STRYKER_SANDBOX_REMOVAL_RULES, checkStrykerSandboxRemoval } =
        await import('#/delivery/verification/stryker-sandbox-removal/stryker-sandbox-removal/stryker-sandbox-removal')
      const name = 'delivery/verification/stryker-sandbox-removal'
      const list = readPendingList(
        root,
        getPendingListPath(name),
        name,
        STRYKER_SANDBOX_REMOVAL_RULES,
      )

      return withListFailures(
        list.failures,
        await checkStrykerSandboxRemoval(root, list.entries, scope),
      )
    },
  },
  'delivery/verification/stryker-signal-cleanup': {
    tier: 'relevant',
    appliesTo: runsMutationTests,
    run: async (root) => {
      const { STRYKER_SIGNAL_CLEANUP_RULES, checkStrykerSignalCleanup } =
        await import('#/delivery/verification/stryker-signal-cleanup/stryker-signal-cleanup/stryker-signal-cleanup')
      const name = 'delivery/verification/stryker-signal-cleanup'
      const list = readPendingList(
        root,
        getPendingListPath(name),
        name,
        STRYKER_SIGNAL_CLEANUP_RULES,
      )

      return withListFailures(list.failures, checkStrykerSignalCleanup(root, list.entries, scope))
    },
  },
  'delivery/verification/uuid-version': {
    tier: 'relevant',
    run: fromSources(
      'delivery/verification/uuid-version',
      async () => {
        const { UUID_VERSION_RULES, checkUuidVersion } =
          await import('#/delivery/verification/uuid-version/uuid-version/uuid-version')

        return { rules: UUID_VERSION_RULES, check: checkUuidVersion }
      },
      scope,
    ),
  },
  'delivery/verification/arbitrary-filter': {
    tier: 'relevant',
    appliesTo: declaresFastCheck,
    run: fromSources(
      'delivery/verification/arbitrary-filter',
      async () => {
        const { ARBITRARY_FILTER_RULES, checkArbitraryFilter } =
          await import('#/delivery/verification/arbitrary-filter/arbitrary-filter/arbitrary-filter')

        return { rules: ARBITRARY_FILTER_RULES, check: checkArbitraryFilter }
      },
      scope,
    ),
  },
  'delivery/verification/mutation-scope': {
    tier: 'relevant',
    appliesTo: runsMutationTests,
    run: async (root) => {
      const { MUTATION_SCOPE_RULES, checkMutationScope } =
        await import('#/delivery/verification/mutation-scope/mutation-scope/mutation-scope')
      const name = 'delivery/verification/mutation-scope'
      const list = readPendingList(root, getPendingListPath(name), name, MUTATION_SCOPE_RULES)

      return withListFailures(list.failures, await checkMutationScope(root, list.entries, scope))
    },
  },
  'security/integrity/project-purity': {
    tier: 'key',
    appliesTo: holdsFile('.project.ts'),
    run: fromSources(
      'security/integrity/project-purity',
      async () => {
        const { PROJECT_PURITY_RULES, checkProjectPurity } =
          await import('#/security/integrity/project-purity/project-purity/project-purity')

        return { rules: PROJECT_PURITY_RULES, check: checkProjectPurity }
      },
      scope,
    ),
  },
  'security/integrity/evolve-purity': {
    tier: 'relevant',
    appliesTo: holdsFile('.evolve.ts'),
    run: fromSources(
      'security/integrity/evolve-purity',
      async () => {
        const { EVOLVE_PURITY_RULES, checkEvolvePurity } =
          await import('#/security/integrity/evolve-purity/evolve-purity/evolve-purity')

        return { rules: EVOLVE_PURITY_RULES, check: checkEvolvePurity }
      },
      scope,
    ),
  },
  'maintainability/analysability/fixture-exports': {
    tier: 'relevant',
    appliesTo: holdsFile('.fixture.ts'),
    run: fromSources(
      'maintainability/analysability/fixture-exports',
      async () => {
        const { FIXTURE_EXPORTS_RULES, checkFixtureExports } =
          await import('#/maintainability/analysability/fixture-exports/fixture-exports/fixture-exports')

        return { rules: FIXTURE_EXPORTS_RULES, check: checkFixtureExports }
      },
      scope,
    ),
  },
  'maintainability/testability/injected-time': {
    tier: 'relevant',
    appliesTo: ({ files }) => files.some((path) => isInScope(config.contextHomes, path)),
    run: fromSources(
      'maintainability/testability/injected-time',
      async () => {
        const { INJECTED_TIME_RULES, checkInjectedTime } =
          await import('#/maintainability/testability/injected-time/injected-time/injected-time')

        return {
          rules: INJECTED_TIME_RULES,
          // The context homes the covered code sits under, the project's own
          check: (input) => checkInjectedTime({ ...input, contextHomes: config.contextHomes }),
        }
      },
      scope,
    ),
  },
  'security/integrity/pure-assign': {
    tier: 'relevant',
    appliesTo: declaresXState,
    run: fromSources(
      'security/integrity/pure-assign',
      async () => {
        const { PURE_ASSIGN_RULES, checkPureAssign } =
          await import('#/security/integrity/pure-assign/pure-assign/pure-assign')

        return { rules: PURE_ASSIGN_RULES, check: checkPureAssign }
      },
      scope,
    ),
  },
  'performance-efficiency/time-behaviour/root-dependencies': {
    tier: 'relevant',
    appliesTo: ({ path, files }) => path === '.' && files.includes('pnpm-workspace.yaml'),
    run: async (root) => {
      const { ROOT_DEPENDENCIES_RULES, checkRootDependencies } =
        await import('#/performance-efficiency/time-behaviour/root-dependencies/root-dependencies/root-dependencies')
      const name = 'performance-efficiency/time-behaviour/root-dependencies'
      const list = readPendingList(root, getPendingListPath(name), name, ROOT_DEPENDENCIES_RULES)

      return withListFailures(list.failures, checkRootDependencies(root, list.entries))
    },
  },
  'compliance/licence/open-source-dependencies': {
    tier: 'relevant',
    appliesTo: declaresOpenSourceLicence,
    run: async (root) => {
      const { OPEN_SOURCE_DEPENDENCIES_RULES, checkOpenSourceDependencies } =
        await import('#/compliance/licence/open-source-dependencies/open-source-dependencies/open-source-dependencies')
      const name = 'compliance/licence/open-source-dependencies'
      const list = readPendingList(
        root,
        getPendingListPath(name),
        name,
        OPEN_SOURCE_DEPENDENCIES_RULES,
      )

      return withListFailures(list.failures, checkOpenSourceDependencies(root, list.entries))
    },
  },
  'maintainability/analysability/error-class-names': {
    tier: 'relevant',
    run: fromSources(
      'maintainability/analysability/error-class-names',
      async () => {
        const { ERROR_CLASS_NAMES_RULES, checkErrorClassNames } =
          await import('#/maintainability/analysability/error-class-names/error-class-names/error-class-names')

        return { rules: ERROR_CLASS_NAMES_RULES, check: checkErrorClassNames }
      },
      scope,
    ),
  },
  'security/integrity/negative-space-test': {
    tier: 'key',
    appliesTo: declaresXState,
    run: async (root) => {
      const { NEGATIVE_SPACE_TEST_RULES, checkNegativeSpaceTest } =
        await import('#/security/integrity/negative-space-test/negative-space-test/negative-space-test')
      const name = 'security/integrity/negative-space-test'
      const list = readPendingList(root, getPendingListPath(name), name, NEGATIVE_SPACE_TEST_RULES)

      return withListFailures(
        list.failures,
        checkNegativeSpaceTest({
          sources: readSources(root, (path) => isInScope(scope, path)),
          pending: list.entries,
          packages: readPackageManifests(root),
        }),
      )
    },
  },
  'reliability/fault-tolerance/version-conflict-guard': {
    tier: 'key',
    appliesTo: declaresEmmett,
    run: fromSources(
      'reliability/fault-tolerance/version-conflict-guard',
      async () => {
        const { VERSION_CONFLICT_GUARD_RULES, checkVersionConflictGuard } =
          await import('#/reliability/fault-tolerance/version-conflict-guard/version-conflict-guard/version-conflict-guard')

        return { rules: VERSION_CONFLICT_GUARD_RULES, check: checkVersionConflictGuard }
      },
      scope,
    ),
  },
  'delivery/verification/property-time-limit': {
    tier: 'relevant',
    appliesTo: declaresFastCheck,
    run: async (root) => {
      const { PROPERTY_TIME_LIMIT_RULES, checkPropertyTimeLimit } =
        await import('#/delivery/verification/property-time-limit/property-time-limit/property-time-limit')
      const name = 'delivery/verification/property-time-limit'
      const list = readPendingList(root, getPendingListPath(name), name, PROPERTY_TIME_LIMIT_RULES)
      const sources = readSources(root, (path) => isInScope(scope, path))
      // Asking Vitest takes a quarter to half a second per configuration, of the edit gate's 2: a
      // scoped run asks only those above a source that sets a limit, none when no source does, and
      // leaves the installed setup files to the full run
      const limited =
        scope === undefined
          ? undefined
          : sources
              .filter(({ text }) => text.includes('interruptAfterTimeLimit'))
              .map(({ path }) => path)

      return withListFailures(
        list.failures,
        checkPropertyTimeLimit({
          sources,
          pending: list.entries,
          ...readVitestProjects(root, limited),
          ...(scope !== undefined && { scope }),
        }),
      )
    },
  },
  'delivery/verification/invariant-coverage': {
    tier: 'relevant',
    appliesTo: declaresFastCheck,
    run: fromSources(
      'delivery/verification/invariant-coverage',
      async () => {
        const { INVARIANT_COVERAGE_RULES, checkInvariantCoverage } =
          await import('#/delivery/verification/invariant-coverage/invariant-coverage/invariant-coverage')

        return { rules: INVARIANT_COVERAGE_RULES, check: checkInvariantCoverage }
      },
      scope,
    ),
  },
  'security/integrity/replay-oracle-test': {
    tier: 'key',
    appliesTo: declaresXState,
    run: async (root) => {
      const { REPLAY_ORACLE_TEST_RULES, checkReplayOracleTest } =
        await import('#/security/integrity/replay-oracle-test/replay-oracle-test/replay-oracle-test')
      const name = 'security/integrity/replay-oracle-test'
      const list = readPendingList(root, getPendingListPath(name), name, REPLAY_ORACLE_TEST_RULES)

      return withListFailures(
        list.failures,
        checkReplayOracleTest({
          sources: readSources(root, (path) => isInScope(scope, path)),
          pending: list.entries,
          packages: readPackageManifests(root),
        }),
      )
    },
  },
  'maintainability/analysability/nest-logger-errors': {
    tier: 'relevant',
    appliesTo: declaresNest,
    run: fromSources(
      'maintainability/analysability/nest-logger-errors',
      async () => {
        const { NEST_LOGGER_ERRORS_RULES, checkNestLoggerErrors } =
          await import('#/maintainability/analysability/nest-logger-errors/nest-logger-errors/nest-logger-errors')

        return { rules: NEST_LOGGER_ERRORS_RULES, check: checkNestLoggerErrors }
      },
      scope,
    ),
  },
  'maintainability/analysability/health-filter-path': {
    tier: 'relevant',
    appliesTo: declares('pino-http', 'nestjs-pino', '@opentelemetry/instrumentation-http'),
    run: fromSources(
      'maintainability/analysability/health-filter-path',
      async () => {
        const { HEALTH_FILTER_PATH_RULES, checkHealthFilterPath } =
          await import('#/maintainability/analysability/health-filter-path/health-filter-path/health-filter-path')

        return { rules: HEALTH_FILTER_PATH_RULES, check: checkHealthFilterPath }
      },
      scope,
    ),
  },
  'maintainability/analysability/fastify-route-template': {
    tier: 'relevant',
    appliesTo: declares(
      'fastify',
      '@nestjs/platform-fastify',
      'express',
      '@nestjs/platform-express',
    ),
    run: async (root) => {
      const { FASTIFY_ROUTE_TEMPLATE_RULES, checkFastifyRouteTemplate } =
        await import('#/maintainability/analysability/fastify-route-template/fastify-route-template/fastify-route-template')
      const name = 'maintainability/analysability/fastify-route-template'
      const list = readPendingList(
        root,
        getPendingListPath(name),
        name,
        FASTIFY_ROUTE_TEMPLATE_RULES,
      )

      return withListFailures(
        list.failures,
        checkFastifyRouteTemplate({
          sources: readSources(root, (path) => isInScope(scope, path)),
          pending: list.entries,
          packages: readPackageManifests(root),
        }),
      )
    },
  },
  'reliability/recoverability/processor-start': {
    tier: 'relevant',
    appliesTo: declares('@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'reliability/recoverability/processor-start',
      async () => {
        const { PROCESSOR_START_RULES, checkProcessorStart } =
          await import('#/reliability/recoverability/processor-start/processor-start/processor-start')

        return { rules: PROCESSOR_START_RULES, check: checkProcessorStart }
      },
      scope,
    ),
  },
  'reliability/recoverability/processor-checkpoints': {
    tier: 'key',
    appliesTo: declaresEmmett,
    run: fromSources(
      'reliability/recoverability/processor-checkpoints',
      async () => {
        const { PROCESSOR_CHECKPOINTS_RULES, checkProcessorCheckpoints } =
          await import('#/reliability/recoverability/processor-checkpoints/processor-checkpoints/processor-checkpoints')

        return { rules: PROCESSOR_CHECKPOINTS_RULES, check: checkProcessorCheckpoints }
      },
      scope,
    ),
  },
  'security/integrity/strict-request-schemas': {
    tier: 'key',
    appliesTo: holdsFile('.http.dto.ts'),
    run: fromSources(
      'security/integrity/strict-request-schemas',
      async () => {
        const { STRICT_REQUEST_SCHEMAS_RULES, checkStrictRequestSchemas } =
          await import('#/security/integrity/strict-request-schemas/strict-request-schemas/strict-request-schemas')

        return { rules: STRICT_REQUEST_SCHEMAS_RULES, check: checkStrictRequestSchemas }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(folder, (path) => path.endsWith('.http.dto.ts') && includes(path)),
    ),
  },
  'security/integrity/origin-check': {
    tier: 'key',
    appliesTo: declares('better-auth'),
    run: fromSources(
      'security/integrity/origin-check',
      async () => {
        const { ORIGIN_CHECK_RULES, checkOriginCheck } =
          await import('#/security/integrity/origin-check/origin-check/origin-check')

        return { rules: ORIGIN_CHECK_RULES, check: checkOriginCheck }
      },
      scope,
      { byText: (text) => text.includes('disableOriginCheck') },
    ),
  },
  'reliability/fault-tolerance/url-refinement': {
    tier: 'relevant',
    appliesTo: declares('zod'),
    run: fromSources(
      'reliability/fault-tolerance/url-refinement',
      async () => {
        const { URL_REFINEMENT_RULES, checkUrlRefinement } =
          await import('#/reliability/fault-tolerance/url-refinement/url-refinement/url-refinement')

        return { rules: URL_REFINEMENT_RULES, check: checkUrlRefinement }
      },
      scope,
    ),
  },
  'maintainability/analysability/opentelemetry-setup': {
    tier: 'relevant',
    appliesTo: declares(
      '@opentelemetry/api',
      '@opentelemetry/sdk-node',
      '@opentelemetry/sdk-trace',
      '@opentelemetry/sdk-logs',
      'bullmq-otel',
    ),
    run: fromSources(
      'maintainability/analysability/opentelemetry-setup',
      async () => {
        const { OPENTELEMETRY_SETUP_RULES, checkOpentelemetrySetup } =
          await import('#/maintainability/analysability/opentelemetry-setup/opentelemetry-setup/opentelemetry-setup')

        return { rules: OPENTELEMETRY_SETUP_RULES, check: checkOpentelemetrySetup }
      },
      scope,
    ),
  },
  'security/integrity/controller-routes': {
    tier: 'key',
    appliesTo: declaresNest,
    run: fromSources(
      'security/integrity/controller-routes',
      async () => {
        const { CONTROLLER_ROUTES_RULES, checkControllerRoutes } =
          await import('#/security/integrity/controller-routes/controller-routes/controller-routes')

        return { rules: CONTROLLER_ROUTES_RULES, check: checkControllerRoutes }
      },
      scope,
    ),
  },
  'compatibility/interoperability/problem-details-filter': {
    tier: 'key',
    appliesTo: declares('@nestjs/platform-fastify', '@nestjs/platform-express'),
    run: fromSources(
      'compatibility/interoperability/problem-details-filter',
      async () => {
        const { PROBLEM_DETAILS_FILTER_RULES, checkProblemDetailsFilter } =
          await import('#/compatibility/interoperability/problem-details-filter/problem-details-filter/problem-details-filter')

        return {
          rules: PROBLEM_DETAILS_FILTER_RULES,
          check: (input, root) =>
            checkProblemDetailsFilter({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
      { byText: (text) => /APP_FILTER|useGlobalFilters|problem\+json/.test(text) },
    ),
  },
  'reliability/faultlessness/decorator-flags': {
    tier: 'relevant',
    appliesTo: declaresNest,
    run: fromSources(
      'reliability/faultlessness/decorator-flags',
      async () => {
        const { DECORATOR_FLAGS_RULES, checkDecoratorFlags } =
          await import('#/reliability/faultlessness/decorator-flags/decorator-flags/decorator-flags')
        const { readCompilerOptions } =
          await import('#/reliability/faultlessness/decorator-flags/read-compiler-options/read-compiler-options')

        return {
          rules: DECORATOR_FLAGS_RULES,
          check: (input, root) =>
            checkDecoratorFlags({
              ...input,
              packages: readPackageManifests(root),
              readOptions: (path) => readCompilerOptions(root, path),
            }),
        }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) => (path === 'tsconfig.json' || path.endsWith('/tsconfig.json')) && includes(path),
        ),
    ),
  },
  'compatibility/interoperability/openapi-schema': {
    tier: 'relevant',
    appliesTo: (_applied, packages) => packages.some(declares('@nestjs/swagger')),
    run: fromSources(
      'compatibility/interoperability/openapi-schema',
      async () => {
        const { OPENAPI_SCHEMA_RULES, checkOpenapiSchema } =
          await import('#/compatibility/interoperability/openapi-schema/openapi-schema/openapi-schema')

        return { rules: OPENAPI_SCHEMA_RULES, check: checkOpenapiSchema }
      },
      scope,
      { byText: (text) => text.includes('setOpenAPIVersion') },
    ),
  },
  'reliability/faultlessness/manifest-import': {
    tier: 'relevant',
    run: fromSources(
      'reliability/faultlessness/manifest-import',
      async () => {
        const { MANIFEST_IMPORT_RULES, checkManifestImport } =
          await import('#/reliability/faultlessness/manifest-import/manifest-import/manifest-import')
        const { readInstalledManifest } =
          await import('#/helpers/read-installed-manifest/read-installed-manifest')

        return {
          rules: MANIFEST_IMPORT_RULES,
          check: (input, root) =>
            checkManifestImport({
              ...input,
              readManifest: (path, name) => readInstalledManifest(root, path, name),
            }),
        }
      },
      scope,
    ),
  },
  'flexibility/installability/engine-range': {
    tier: 'relevant',
    appliesTo: declaresNodeRange,
    run: fromSources(
      'flexibility/installability/engine-range',
      async () => {
        const { ENGINE_RANGE_RULES, checkEngineRange } =
          await import('#/flexibility/installability/engine-range/engine-range/engine-range')
        const { readInstalledManifest } =
          await import('#/helpers/read-installed-manifest/read-installed-manifest')

        return {
          rules: ENGINE_RANGE_RULES,
          check: (input, root) =>
            checkEngineRange({
              ...input,
              readManifest: (path, name) => readInstalledManifest(root, path, name),
            }),
        }
      },
      scope,
      { byPath: (path) => path === 'package.json' },
      readManifestFiles,
    ),
  },
  'security/integrity/event-store-migration': {
    tier: 'relevant',
    appliesTo: declares('@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'security/integrity/event-store-migration',
      async () => {
        const { EVENT_STORE_MIGRATION_RULES, checkEventStoreMigration } =
          await import('#/security/integrity/event-store-migration/event-store-migration/event-store-migration')

        return { rules: EVENT_STORE_MIGRATION_RULES, check: checkEventStoreMigration }
      },
      scope,
      { byText: (text) => text.includes('.schema.migrate(') },
    ),
  },
  'flexibility/installability/emmett-esdb-client': {
    tier: 'relevant',
    appliesTo: declares('@event-driven-io/emmett-esdb'),
    run: fromSources(
      'flexibility/installability/emmett-esdb-client',
      async () => {
        const { EMMETT_ESDB_CLIENT_RULES, checkEmmettEsdbClient } =
          await import('#/flexibility/installability/emmett-esdb-client/emmett-esdb-client/emmett-esdb-client')

        return { rules: EMMETT_ESDB_CLIENT_RULES, check: checkEmmettEsdbClient }
      },
      scope,
      {},
      readManifestFiles,
    ),
  },
  'reliability/faultlessness/anchored-manifest-path': {
    tier: 'relevant',
    run: fromSources(
      'reliability/faultlessness/anchored-manifest-path',
      async () => {
        const { ANCHORED_MANIFEST_PATH_RULES, checkAnchoredManifestPath } =
          await import('#/reliability/faultlessness/anchored-manifest-path/anchored-manifest-path/anchored-manifest-path')

        return { rules: ANCHORED_MANIFEST_PATH_RULES, check: checkAnchoredManifestPath }
      },
      scope,
    ),
  },
  'maintainability/analysability/partitioned-table-size': {
    tier: 'relevant',
    appliesTo: holdsFile('.sql'),
    run: fromSources(
      'maintainability/analysability/partitioned-table-size',
      async () => {
        const { PARTITIONED_TABLE_SIZE_RULES, checkPartitionedTableSize } =
          await import('#/maintainability/analysability/partitioned-table-size/partitioned-table-size/partitioned-table-size')

        return { rules: PARTITIONED_TABLE_SIZE_RULES, check: checkPartitionedTableSize }
      },
      scope,
      { byText: (text) => /partition\s+by/i.test(text) },
      (folder, includes) => readFiles(folder, (path) => holdsSql(path) && includes(path)),
    ),
  },
  'maintainability/analysability/sql-query-receiver': {
    tier: 'relevant',
    appliesTo: ({ files }) => files.some((path) => /(?:otel|collector)[^/]*\.ya?ml$/.test(path)),
    run: fromSources(
      'maintainability/analysability/sql-query-receiver',
      async () => {
        const { SQL_QUERY_RECEIVER_RULES, checkSqlQueryReceiver } =
          await import('#/maintainability/analysability/sql-query-receiver/sql-query-receiver/sql-query-receiver')

        return { rules: SQL_QUERY_RECEIVER_RULES, check: checkSqlQueryReceiver }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) => /\.ya?ml$/.test(path) && !path.endsWith('pnpm-lock.yaml') && includes(path),
        ),
    ),
  },
  'maintainability/analysability/catalog-query-schema': {
    tier: 'relevant',
    appliesTo: queriesPostgres,
    run: fromSources(
      'maintainability/analysability/catalog-query-schema',
      async () => {
        const { CATALOG_QUERY_SCHEMA_RULES, checkCatalogQuerySchema } =
          await import('#/maintainability/analysability/catalog-query-schema/catalog-query-schema/catalog-query-schema')

        return { rules: CATALOG_QUERY_SCHEMA_RULES, check: checkCatalogQuerySchema }
      },
      scope,
      {},
      (folder, includes) => readFiles(folder, (path) => holdsSql(path) && includes(path)),
    ),
  },
  'reliability/faultlessness/vacuum-threshold-version': {
    tier: 'relevant',
    appliesTo: queriesPostgres,
    run: fromSources(
      'reliability/faultlessness/vacuum-threshold-version',
      async () => {
        const { VACUUM_THRESHOLD_VERSION_RULES, checkVacuumThresholdVersion } =
          await import('#/reliability/faultlessness/vacuum-threshold-version/vacuum-threshold-version/vacuum-threshold-version')

        return { rules: VACUUM_THRESHOLD_VERSION_RULES, check: checkVacuumThresholdVersion }
      },
      scope,
      { byText: (text) => /postgres:\d/.test(text) },
      (folder, includes) => readFiles(folder, (path) => holdsSql(path) && includes(path)),
    ),
  },
  'maintainability/modularity/schema-ownership': {
    tier: 'key',
    appliesTo: (applied) =>
      declares('drizzle-orm')(applied) &&
      applied.files.some((path) => isInScope(config.contextHomes, path)),
    run: fromSources(
      'maintainability/modularity/schema-ownership',
      async () => {
        const { SCHEMA_OWNERSHIP_RULES, checkSchemaOwnership } =
          await import('#/maintainability/modularity/schema-ownership/schema-ownership/schema-ownership')

        return {
          rules: SCHEMA_OWNERSHIP_RULES,
          check: (input) => checkSchemaOwnership({ ...input, contextHomes: config.contextHomes }),
        }
      },
      scope,
      { byText: (text) => text.includes('pgSchema(') },
    ),
  },
  'maintainability/modularity/slice-independence': {
    tier: 'key',
    appliesTo: holdsSlice(config.contextHomes),
    run: fromSources(
      'maintainability/modularity/slice-independence',
      async () => {
        const { SLICE_INDEPENDENCE_RULES, checkSliceIndependence } =
          await import('#/maintainability/modularity/slice-independence/slice-independence/slice-independence')

        return {
          rules: SLICE_INDEPENDENCE_RULES,
          check: (input, root) =>
            checkSliceIndependence({
              ...input,
              contextHomes: config.contextHomes,
              packages: readPackageManifests(root),
            }),
        }
      },
      scope,
    ),
  },
  'maintainability/modularity/slice-joins': {
    tier: 'relevant',
    appliesTo: holdsSlice(config.contextHomes),
    run: fromSources(
      'maintainability/modularity/slice-joins',
      async () => {
        const { SLICE_JOINS_RULES, checkSliceJoins } =
          await import('#/maintainability/modularity/slice-joins/slice-joins/slice-joins')

        return {
          rules: SLICE_JOINS_RULES,
          check: (input) => checkSliceJoins({ ...input, contextHomes: config.contextHomes }),
        }
      },
      scope,
    ),
  },
  'maintainability/modularity/write-path-reads': {
    tier: 'key',
    appliesTo: holdsSlice(config.contextHomes),
    run: fromSources(
      'maintainability/modularity/write-path-reads',
      async () => {
        const { WRITE_PATH_READS_RULES, checkWritePathReads } =
          await import('#/maintainability/modularity/write-path-reads/write-path-reads/write-path-reads')

        return {
          rules: WRITE_PATH_READS_RULES,
          check: (input, root) =>
            checkWritePathReads({
              ...input,
              contextHomes: config.contextHomes,
              packages: readPackageManifests(root),
            }),
        }
      },
      scope,
    ),
  },
  'maintainability/modularity/table-consumers': {
    tier: 'relevant',
    appliesTo: (_applied, packages) => packages.some(holdsFile('.table.ts')),
    run: fromSources(
      'maintainability/modularity/table-consumers',
      async () => {
        const { TABLE_CONSUMERS_RULES, checkTableConsumers } =
          await import('#/maintainability/modularity/table-consumers/table-consumers/table-consumers')

        return {
          rules: TABLE_CONSUMERS_RULES,
          check: (input, root) =>
            checkTableConsumers({
              ...input,
              contextHomes: config.contextHomes,
              packages: readPackageManifests(root),
            }),
        }
      },
      scope,
      { byText: (text) => /\.table(?:\.ts)?['"]/.test(text) },
    ),
  },
  'reliability/faultlessness/projector-registry': {
    tier: 'relevant',
    appliesTo: holdsFile('.projector.ts'),
    run: fromSources(
      'reliability/faultlessness/projector-registry',
      async () => {
        const { PROJECTOR_REGISTRY_RULES, checkProjectorRegistry } =
          await import('#/reliability/faultlessness/projector-registry/projector-registry/projector-registry')

        return {
          rules: PROJECTOR_REGISTRY_RULES,
          check: (input, root) =>
            checkProjectorRegistry({
              ...input,
              contextHomes: config.contextHomes,
              packages: readPackageManifests(root),
            }),
        }
      },
      scope,
      { byPath: (path) => path.endsWith('/projector-registry.ts') },
    ),
  },
  'security/confidentiality/personal-data-columns': {
    tier: 'key',
    appliesTo: holdsFile('.table.ts'),
    run: fromSources(
      'security/confidentiality/personal-data-columns',
      async () => {
        const { PERSONAL_DATA_COLUMNS_RULES, checkPersonalDataColumns } =
          await import('#/security/confidentiality/personal-data-columns/personal-data-columns/personal-data-columns')

        return { rules: PERSONAL_DATA_COLUMNS_RULES, check: checkPersonalDataColumns }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(folder, (path) => path.endsWith('.table.ts') && includes(path)),
    ),
  },
  'security/confidentiality/erasure-handlers': {
    tier: 'key',
    appliesTo: holdsFile('.table.ts'),
    run: fromSources(
      'security/confidentiality/erasure-handlers',
      async () => {
        const { ERASURE_HANDLERS_RULES, checkErasureHandlers } =
          await import('#/security/confidentiality/erasure-handlers/erasure-handlers/erasure-handlers')

        return {
          rules: ERASURE_HANDLERS_RULES,
          check: (input, root) =>
            checkErasureHandlers({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
      { byPath: (path) => path.endsWith('/erasure-registry.ts') },
    ),
  },
  'security/integrity/production-build': {
    tier: 'key',
    appliesTo: holdsFile('/tsconfig.build.json'),
    run: fromSources(
      'security/integrity/production-build',
      async () => {
        const { PRODUCTION_BUILD_RULES, checkProductionBuild } =
          await import('#/security/integrity/production-build/production-build/production-build')
        const { listBuildFiles } =
          await import('#/security/integrity/production-build/list-build-files/list-build-files')

        return {
          rules: PRODUCTION_BUILD_RULES,
          check: (input, root) =>
            checkProductionBuild({
              ...input,
              listBuildFiles: (path) => listBuildFiles(root, path),
            }),
        }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) =>
            (path === 'tsconfig.build.json' || path.endsWith('/tsconfig.build.json')) &&
            includes(path),
        ),
    ),
  },
  'maintainability/analysability/adr-template': {
    tier: 'relevant',
    appliesTo: ({ files }) => files.some((path) => /(?:^|\/)docs\/adr\/\d{4}-/.test(path)),
    run: fromSources(
      'maintainability/analysability/adr-template',
      async () => {
        const { ADR_TEMPLATE_RULES, checkAdrTemplate } =
          await import('#/maintainability/analysability/adr-template/adr-template/adr-template')

        return { rules: ADR_TEMPLATE_RULES, check: checkAdrTemplate }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(folder, (path) => /(?:^|\/)docs\/adr\/[^/]+$/.test(path) && includes(path)),
    ),
  },
  'delivery/verification/vitest-membership': {
    tier: 'key',
    appliesTo: declares('vitest'),
    // A scoped run leaves it to the full one: Vitest takes a quarter to half a second per
    // configuration to answer, of the edit gate's 2
    run:
      scope === undefined
        ? fromSources(
            'delivery/verification/vitest-membership',
            async () => {
              const { VITEST_MEMBERSHIP_RULES, checkVitestMembership } =
                await import('#/delivery/verification/vitest-membership/vitest-membership/vitest-membership')

              const { askVitest } =
                await import('#/delivery/verification/vitest-membership/ask-vitest/ask-vitest')

              return {
                rules: VITEST_MEMBERSHIP_RULES,
                check: (input, root) =>
                  checkVitestMembership({
                    ...input,
                    answer: askVitest(
                      root,
                      input.sources
                        .map(({ path }) => path)
                        .filter((path) => /\.test\.tsx?$/.test(path)),
                    ),
                  }),
              }
            },
            scope,
          )
        : () => Promise.resolve({ failures: [], notices: [] }),
  },
  'maintainability/modularity/package-exports': {
    tier: 'key',
    appliesTo: (applied) => isWorkspaceMember(applied) && declaresExports(applied),
    run: fromSources(
      'maintainability/modularity/package-exports',
      async () => {
        const { PACKAGE_EXPORTS_RULES, checkPackageExports } =
          await import('#/maintainability/modularity/package-exports/package-exports/package-exports')
        const { listFilesOnDisk } = await import('#/helpers/list-files-on-disk/list-files-on-disk')

        return {
          rules: PACKAGE_EXPORTS_RULES,
          check: (input, root) => checkPackageExports({ ...input, files: listFilesOnDisk(root) }),
        }
      },
      scope,
      {},
      readManifestFiles,
    ),
  },
  'delivery/verification/stryker-static-mutants': {
    tier: 'relevant',
    appliesTo: runsMutationTests,
    run: fromSources(
      'delivery/verification/stryker-static-mutants',
      async () => {
        const { STRYKER_STATIC_MUTANTS_RULES, checkStrykerStaticMutants } =
          await import('#/delivery/verification/stryker-static-mutants/stryker-static-mutants/stryker-static-mutants')
        const { readStrykerSetting } =
          await import('#/helpers/read-stryker-setting/read-stryker-setting')

        return {
          rules: STRYKER_STATIC_MUTANTS_RULES,
          check: async (input, root) =>
            checkStrykerStaticMutants({
              ...input,
              settings: await readStrykerSetting(
                root,
                input.sources.map(({ path }) => path).filter(isStrykerConfiguration),
                'ignoreStatic',
              ),
            }),
        }
      },
      scope,
      {},
      listFiles,
    ),
  },
  'delivery/continuous-integration/mutation-matrix': {
    tier: 'key',
    appliesTo: (_applied, packages) =>
      packages.some(runsMutationTests) &&
      packages.some(({ files }) => files.some((path) => path.startsWith('.github/workflows/'))),
    run: fromSources(
      'delivery/continuous-integration/mutation-matrix',
      async () => {
        const { MUTATION_MATRIX_RULES, checkMutationMatrix } =
          await import('#/delivery/continuous-integration/mutation-matrix/mutation-matrix/mutation-matrix')

        return {
          rules: MUTATION_MATRIX_RULES,
          check: (input, root) =>
            checkMutationMatrix({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path) && includes(path),
        ),
    ),
  },
  'delivery/continuous-integration/pre-commit-reach': {
    tier: 'relevant',
    appliesTo: holdsScript('verify:pre-commit'),
    run: fromSources(
      'delivery/continuous-integration/pre-commit-reach',
      async () => {
        const { PRE_COMMIT_REACH_RULES, checkPreCommitReach } =
          await import('#/delivery/continuous-integration/pre-commit-reach/pre-commit-reach/pre-commit-reach')

        return { rules: PRE_COMMIT_REACH_RULES, check: checkPreCommitReach }
      },
      scope,
      {},
      (folder, includes) => readFiles(folder, (path) => path === 'package.json' && includes(path)),
    ),
  },
  'maintainability/analysability/root-documents': {
    tier: 'relevant',
    appliesTo: holdsFile('/plan.md', '/handoff.md', '/AGENTS.md'),
    run: fromSources(
      'maintainability/analysability/root-documents',
      async () => {
        const { ROOT_DOCUMENTS_RULES, checkRootDocuments } =
          await import('#/maintainability/analysability/root-documents/root-documents/root-documents')

        return { rules: ROOT_DOCUMENTS_RULES, check: checkRootDocuments }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) => /(?:^|\/)(?:plan|handoff|AGENTS)\.md$/.test(path) && includes(path),
        ),
    ),
  },
  'compliance/licence/licence-file': {
    tier: 'key',
    appliesTo: declaresLicence,
    run: fromSources(
      'compliance/licence/licence-file',
      async () => {
        const { LICENCE_FILE_RULES, checkLicenceFile } =
          await import('#/compliance/licence/licence-file/licence-file/licence-file')
        const { readLicence } =
          await import('#/compliance/licence/licence-file/read-licence/read-licence')

        return {
          rules: LICENCE_FILE_RULES,
          check: (input, root) =>
            checkLicenceFile({ ...input, readLicence: (folder) => readLicence(root, folder) }),
        }
      },
      scope,
      {},
      readManifestFiles,
    ),
  },
  'delivery/configuration-management/generated-files': {
    tier: 'relevant',
    run: fromSources(
      'delivery/configuration-management/generated-files',
      async () => {
        const { GENERATED_FILES_RULES, checkGeneratedFiles } =
          await import('#/delivery/configuration-management/generated-files/generated-files/generated-files')

        return { rules: GENERATED_FILES_RULES, check: checkGeneratedFiles }
      },
      scope,
      {},
      listFiles,
    ),
  },
  'security/confidentiality/event-personal-data': {
    tier: 'key',
    appliesTo: holdsFile('.event.ts', '-events.ts'),
    run: fromSources(
      'security/confidentiality/event-personal-data',
      async () => {
        const { EVENT_PERSONAL_DATA_RULES, checkEventPersonalData } =
          await import('#/security/confidentiality/event-personal-data/event-personal-data/event-personal-data')

        return { rules: EVENT_PERSONAL_DATA_RULES, check: checkEventPersonalData }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => (path.endsWith('.event.ts') || path.endsWith('-events.ts')) && includes(path),
        ),
    ),
  },
  'reliability/fault-tolerance/reactor-commands': {
    tier: 'key',
    appliesTo: holdsFile('.reactor.ts', '.react.ts'),
    run: fromSources(
      'reliability/fault-tolerance/reactor-commands',
      async () => {
        const { REACTOR_COMMANDS_RULES, checkReactorCommands } =
          await import('#/reliability/fault-tolerance/reactor-commands/reactor-commands/reactor-commands')

        return { rules: REACTOR_COMMANDS_RULES, check: checkReactorCommands }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => (path.endsWith('.reactor.ts') || path.endsWith('.react.ts')) && includes(path),
        ),
    ),
  },
  'reliability/faultlessness/unhandled-event': {
    tier: 'key',
    appliesTo: holdsFile('.evolve.ts', '.project.ts'),
    run: fromSources(
      'reliability/faultlessness/unhandled-event',
      async () => {
        const { UNHANDLED_EVENT_RULES, checkUnhandledEvent } =
          await import('#/reliability/faultlessness/unhandled-event/unhandled-event/unhandled-event')

        return { rules: UNHANDLED_EVENT_RULES, check: checkUnhandledEvent }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => (path.endsWith('.evolve.ts') || path.endsWith('.project.ts')) && includes(path),
        ),
    ),
  },
  'reliability/availability/partition-detach': {
    tier: 'key',
    appliesTo: queriesPostgres,
    run: fromSources(
      'reliability/availability/partition-detach',
      async () => {
        const { PARTITION_DETACH_RULES, checkPartitionDetach } =
          await import('#/reliability/availability/partition-detach/partition-detach/partition-detach')

        return { rules: PARTITION_DETACH_RULES, check: checkPartitionDetach }
      },
      scope,
      { byText: (text) => /partition\s+of[\s\S]*?default/i.test(text) },
      (folder, includes) => readFiles(folder, (path) => holdsSql(path) && includes(path)),
    ),
  },
  'reliability/faultlessness/statement-alone': {
    tier: 'key',
    appliesTo: queriesPostgres,
    run: fromSources(
      'reliability/faultlessness/statement-alone',
      async () => {
        const { STATEMENT_ALONE_RULES, checkStatementAlone } =
          await import('#/reliability/faultlessness/statement-alone/statement-alone/statement-alone')

        return { rules: STATEMENT_ALONE_RULES, check: checkStatementAlone }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(folder, (path) => /\.(?:sql|tsx?)$/.test(path) && includes(path)),
    ),
  },
  'performance-efficiency/resource-utilization/collector-query-cost': {
    tier: 'relevant',
    appliesTo: ({ files }) => files.some((path) => /(?:otel|collector)[^/]*\.ya?ml$/.test(path)),
    run: fromSources(
      'performance-efficiency/resource-utilization/collector-query-cost',
      async () => {
        const { COLLECTOR_QUERY_COST_RULES, checkCollectorQueryCost } =
          await import('#/performance-efficiency/resource-utilization/collector-query-cost/collector-query-cost/collector-query-cost')

        return { rules: COLLECTOR_QUERY_COST_RULES, check: checkCollectorQueryCost }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) => /\.ya?ml$/.test(path) && !path.endsWith('pnpm-lock.yaml') && includes(path),
        ),
    ),
  },
  'maintainability/analysability/manual-vacuum-alert': {
    tier: 'relevant',
    appliesTo: ({ files }) =>
      files.some((path) => /(?:alert|rule)[^/]*(?:\/[^/]+)*\.ya?ml$/i.test(path)),
    run: fromSources(
      'maintainability/analysability/manual-vacuum-alert',
      async () => {
        const { MANUAL_VACUUM_ALERT_RULES, checkManualVacuumAlert } =
          await import('#/maintainability/analysability/manual-vacuum-alert/manual-vacuum-alert/manual-vacuum-alert')

        return { rules: MANUAL_VACUUM_ALERT_RULES, check: checkManualVacuumAlert }
      },
      scope,
      {},
      (folder, includes) =>
        readFiles(
          folder,
          (path) => /\.ya?ml$/.test(path) && !path.endsWith('pnpm-lock.yaml') && includes(path),
        ),
    ),
  },
  'maintainability/analysability/vacuum-horizon-metric': {
    tier: 'relevant',
    appliesTo: ({ files }) => files.some((path) => /(?:otel|collector)[^/]*\.ya?ml$/.test(path)),
    run: fromSources(
      'maintainability/analysability/vacuum-horizon-metric',
      async () => {
        const { VACUUM_HORIZON_METRIC_RULES, checkVacuumHorizonMetric } =
          await import('#/maintainability/analysability/vacuum-horizon-metric/vacuum-horizon-metric/vacuum-horizon-metric')

        return { rules: VACUUM_HORIZON_METRIC_RULES, check: checkVacuumHorizonMetric }
      },
      scope,
      { byText: (text) => text.includes('backend_xmin') },
      (folder, includes) =>
        readFiles(
          folder,
          (path) => /\.ya?ml$/.test(path) && !path.endsWith('pnpm-lock.yaml') && includes(path),
        ),
    ),
  },
  'reliability/faultlessness/statistics-flush': {
    tier: 'relevant',
    appliesTo: queriesPostgres,
    run: fromSources(
      'reliability/faultlessness/statistics-flush',
      async () => {
        const { STATISTICS_FLUSH_RULES, checkStatisticsFlush } =
          await import('#/reliability/faultlessness/statistics-flush/statistics-flush/statistics-flush')

        return { rules: STATISTICS_FLUSH_RULES, check: checkStatisticsFlush }
      },
      scope,
    ),
  },
  'delivery/configuration-management/verified-emmett-version': {
    tier: 'relevant',
    appliesTo: declaresEmmett,
    run: fromSources(
      'delivery/configuration-management/verified-emmett-version',
      async () => {
        const { VERIFIED_EMMETT_VERSION_RULES, checkVerifiedEmmettVersion } =
          await import('#/delivery/configuration-management/verified-emmett-version/verified-emmett-version/verified-emmett-version')
        const { readInstalledManifest } =
          await import('#/helpers/read-installed-manifest/read-installed-manifest')

        return {
          rules: VERIFIED_EMMETT_VERSION_RULES,
          check: (input, root) =>
            checkVerifiedEmmettVersion({
              ...input,
              readManifest: (path, name) => readInstalledManifest(root, path, name),
            }),
        }
      },
      scope,
      {},
      readManifestFiles,
    ),
  },
  'security/integrity/stream-sentinel': {
    tier: 'key',
    appliesTo: declares('@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'security/integrity/stream-sentinel',
      async () => {
        const { STREAM_SENTINEL_RULES, checkStreamSentinel } =
          await import('#/security/integrity/stream-sentinel/stream-sentinel/stream-sentinel')

        return { rules: STREAM_SENTINEL_RULES, check: checkStreamSentinel }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => !/\.(?:test|spec|fixture)\.tsx?$/.test(path) && includes(path),
        ),
    ),
  },
  'security/integrity/command-handler-version': {
    tier: 'key',
    appliesTo: declares('@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'security/integrity/command-handler-version',
      async () => {
        const { COMMAND_HANDLER_VERSION_RULES, checkCommandHandlerVersion } =
          await import('#/security/integrity/command-handler-version/command-handler-version/command-handler-version')

        return { rules: COMMAND_HANDLER_VERSION_RULES, check: checkCommandHandlerVersion }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => !/\.(?:test|spec|fixture)\.tsx?$/.test(path) && includes(path),
        ),
    ),
  },
  'security/integrity/session-atomicity': {
    tier: 'key',
    appliesTo: declares('@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'security/integrity/session-atomicity',
      async () => {
        const { SESSION_ATOMICITY_RULES, checkSessionAtomicity } =
          await import('#/security/integrity/session-atomicity/session-atomicity/session-atomicity')

        return { rules: SESSION_ATOMICITY_RULES, check: checkSessionAtomicity }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => !/\.(?:test|spec|fixture)\.tsx?$/.test(path) && includes(path),
        ),
    ),
  },
  'security/integrity/nested-transactions': {
    tier: 'key',
    appliesTo: declares('@event-driven-io/dumbo', '@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'security/integrity/nested-transactions',
      async () => {
        const { NESTED_TRANSACTIONS_RULES, checkNestedTransactions } =
          await import('#/security/integrity/nested-transactions/nested-transactions/nested-transactions')
        const { readInstalledManifest } =
          await import('#/helpers/read-installed-manifest/read-installed-manifest')

        return {
          rules: NESTED_TRANSACTIONS_RULES,
          check: (input, root) =>
            checkNestedTransactions({
              ...input,
              readManifest: (path, name) => readInstalledManifest(root, path, name),
            }),
        }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => !/\.(?:test|spec|fixture)\.tsx?$/.test(path) && includes(path),
        ),
    ),
  },
  'reliability/faultlessness/processor-consumer': {
    tier: 'key',
    appliesTo: declares('@event-driven-io/emmett-postgresql'),
    run: fromSources(
      'reliability/faultlessness/processor-consumer',
      async () => {
        const { PROCESSOR_CONSUMER_RULES, checkProcessorConsumer } =
          await import('#/reliability/faultlessness/processor-consumer/processor-consumer/processor-consumer')
        const { readInstalledManifest } =
          await import('#/helpers/read-installed-manifest/read-installed-manifest')

        return {
          rules: PROCESSOR_CONSUMER_RULES,
          check: (input, root) =>
            checkProcessorConsumer({
              ...input,
              readManifest: (path, name) => readInstalledManifest(root, path, name),
            }),
        }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => !/\.(?:test|spec|fixture)\.tsx?$/.test(path) && includes(path),
        ),
    ),
  },
  'reliability/faultlessness/shutdown-owner': {
    tier: 'key',
    appliesTo: declares('close-with-grace'),
    run: fromSources(
      'reliability/faultlessness/shutdown-owner',
      async () => {
        const { SHUTDOWN_OWNER_RULES, checkShutdownOwner } =
          await import('#/reliability/faultlessness/shutdown-owner/shutdown-owner/shutdown-owner')

        return { rules: SHUTDOWN_OWNER_RULES, check: checkShutdownOwner }
      },
      scope,
      {},
      (folder, includes) =>
        readSources(
          folder,
          (path) => !/\.(?:test|spec|fixture)\.tsx?$/.test(path) && includes(path),
        ),
    ),
  },
  'compliance/licence/dependency-licence': {
    tier: 'relevant',
    run: fromSources(
      'compliance/licence/dependency-licence',
      async () => {
        const { DEPENDENCY_LICENCE_RULES, checkDependencyLicence } =
          await import('#/compliance/licence/dependency-licence/dependency-licence/dependency-licence')
        const { readInstalledManifest } =
          await import('#/helpers/read-installed-manifest/read-installed-manifest')

        return {
          rules: DEPENDENCY_LICENCE_RULES,
          check: (input, root) =>
            checkDependencyLicence({
              ...input,
              readManifest: (path, name) => readInstalledManifest(root, path, name),
            }),
        }
      },
      scope,
      {},
      readManifestFiles,
    ),
  },
  'delivery/verification/property-equality': {
    tier: 'key',
    appliesTo: declaresFastCheck,
    run: fromSources(
      'delivery/verification/property-equality',
      async () => {
        const { PROPERTY_EQUALITY_RULES, checkPropertyEquality } =
          await import('#/delivery/verification/property-equality/property-equality/property-equality')

        return { rules: PROPERTY_EQUALITY_RULES, check: checkPropertyEquality }
      },
      scope,
    ),
  },
  'delivery/verification/property-seed': {
    tier: 'relevant',
    appliesTo: declaresFastCheck,
    run: fromSources(
      'delivery/verification/property-seed',
      async () => {
        const { PROPERTY_SEED_RULES, checkPropertySeed } =
          await import('#/delivery/verification/property-seed/property-seed/property-seed')

        return { rules: PROPERTY_SEED_RULES, check: checkPropertySeed }
      },
      scope,
    ),
  },
  'delivery/verification/exhaustive-arbitrary': {
    tier: 'relevant',
    appliesTo: declaresFastCheck,
    run: fromSources(
      'delivery/verification/exhaustive-arbitrary',
      async () => {
        const { EXHAUSTIVE_ARBITRARY_RULES, checkExhaustiveArbitrary } =
          await import('#/delivery/verification/exhaustive-arbitrary/exhaustive-arbitrary/exhaustive-arbitrary')

        return {
          rules: EXHAUSTIVE_ARBITRARY_RULES,
          check: (input, root) =>
            checkExhaustiveArbitrary({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
    ),
  },
  'security/integrity/pure-rehydration': {
    tier: 'key',
    appliesTo: declaresXState,
    run: fromSources(
      'security/integrity/pure-rehydration',
      async () => {
        const { PURE_REHYDRATION_RULES, checkPureRehydration } =
          await import('#/security/integrity/pure-rehydration/pure-rehydration/pure-rehydration')

        return {
          rules: PURE_REHYDRATION_RULES,
          check: (input, root) =>
            checkPureRehydration({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
    ),
  },
  'security/integrity/replayable-machine': {
    tier: 'key',
    appliesTo: declaresXState,
    run: fromSources(
      'security/integrity/replayable-machine',
      async () => {
        const { REPLAYABLE_MACHINE_RULES, checkReplayableMachine } =
          await import('#/security/integrity/replayable-machine/replayable-machine/replayable-machine')

        return {
          rules: REPLAYABLE_MACHINE_RULES,
          check: (input, root) =>
            checkReplayableMachine({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
    ),
  },
  'maintainability/modifiability/xstate-test-dependency': {
    tier: 'relevant',
    appliesTo: declares('xstate', '@xstate/test'),
    run: fromSources(
      'maintainability/modifiability/xstate-test-dependency',
      async () => {
        const { XSTATE_TEST_DEPENDENCY_RULES, checkXstateTestDependency } =
          await import('#/maintainability/modifiability/xstate-test-dependency/xstate-test-dependency/xstate-test-dependency')

        return { rules: XSTATE_TEST_DEPENDENCY_RULES, check: checkXstateTestDependency }
      },
      scope,
      {},
      (folder, includes) => [
        ...readManifestFiles(folder, includes),
        ...readFiles(folder, (path) => path === 'pnpm-workspace.yaml' && includes(path)),
      ],
    ),
  },
  'maintainability/modularity/error-parents': {
    tier: 'relevant',
    appliesTo: (_applied, packages) =>
      packages.some(({ files }) => files.some((path) => /(?:^|\/)src\/core\/errors\//.test(path))),
    run: fromSources(
      'maintainability/modularity/error-parents',
      async () => {
        const { ERROR_PARENTS_RULES, checkErrorParents } =
          await import('#/maintainability/modularity/error-parents/error-parents/error-parents')

        return { rules: ERROR_PARENTS_RULES, check: checkErrorParents }
      },
      scope,
    ),
  },
  'maintainability/modularity/error-files': {
    tier: 'relevant',
    run: fromSources(
      'maintainability/modularity/error-files',
      async () => {
        const { ERROR_FILES_RULES, checkErrorFiles } =
          await import('#/maintainability/modularity/error-files/error-files/error-files')

        return { rules: ERROR_FILES_RULES, check: checkErrorFiles }
      },
      scope,
    ),
  },
  'maintainability/modularity/environment-reads': {
    tier: 'key',
    appliesTo: (_applied, packages) => packages.some(declaresNest),
    run: fromSources(
      'maintainability/modularity/environment-reads',
      async () => {
        const { ENVIRONMENT_READS_RULES, checkEnvironmentReads } =
          await import('#/maintainability/modularity/environment-reads/environment-reads/environment-reads')

        return {
          rules: ENVIRONMENT_READS_RULES,
          check: (input) =>
            checkEnvironmentReads({
              ...input,
              contextHomes: config.contextHomes,
              compositionRoot: config.compositionRoot,
            }),
        }
      },
      scope,
    ),
  },
  'security/integrity/database-clients': {
    tier: 'key',
    appliesTo: declares('pg', 'postgres', 'drizzle-orm'),
    run: fromSources(
      'security/integrity/database-clients',
      async () => {
        const { DATABASE_CLIENTS_RULES, checkDatabaseClients } =
          await import('#/security/integrity/database-clients/database-clients/database-clients')

        return {
          rules: DATABASE_CLIENTS_RULES,
          check: (input) =>
            checkDatabaseClients({ ...input, builders: config.databaseClientBuilders }),
        }
      },
      scope,
    ),
  },
  'delivery/verification/no-snapshots': {
    tier: 'relevant',
    appliesTo: declares('vitest'),
    run: fromSources(
      'delivery/verification/no-snapshots',
      async () => {
        const { NO_SNAPSHOTS_RULES, checkNoSnapshots } =
          await import('#/delivery/verification/no-snapshots/no-snapshots/no-snapshots')

        return { rules: NO_SNAPSHOTS_RULES, check: checkNoSnapshots }
      },
      scope,
    ),
  },
  'security/integrity/request-validation': {
    tier: 'key',
    appliesTo: declaresNest,
    run: fromSources(
      'security/integrity/request-validation',
      async () => {
        const { REQUEST_VALIDATION_RULES, checkRequestValidation } =
          await import('#/security/integrity/request-validation/request-validation/request-validation')

        return {
          rules: REQUEST_VALIDATION_RULES,
          check: (input, root) =>
            checkRequestValidation({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
      { byText: (text) => /APP_PIPE|useGlobalPipes/.test(text) },
    ),
  },
  'compatibility/interoperability/exception-error-code': {
    tier: 'relevant',
    appliesTo: (_applied, packages) => packages.some(declaresNest),
    run: fromSources(
      'compatibility/interoperability/exception-error-code',
      async () => {
        const { EXCEPTION_ERROR_CODE_RULES, checkExceptionErrorCode } =
          await import('#/compatibility/interoperability/exception-error-code/exception-error-code/exception-error-code')

        return { rules: EXCEPTION_ERROR_CODE_RULES, check: checkExceptionErrorCode }
      },
      scope,
    ),
  },
  'reliability/faultlessness/route-conflicts': {
    tier: 'relevant',
    appliesTo: declares('@nestjs/platform-express', '@nestjs/platform-fastify'),
    run: fromSources(
      'reliability/faultlessness/route-conflicts',
      async () => {
        const { ROUTE_CONFLICTS_RULES, checkRouteConflicts } =
          await import('#/reliability/faultlessness/route-conflicts/route-conflicts/route-conflicts')

        return {
          rules: ROUTE_CONFLICTS_RULES,
          check: (input, root) =>
            checkRouteConflicts({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
    ),
  },
  'security/confidentiality/response-schemas': {
    tier: 'relevant',
    appliesTo: declaresNest,
    run: fromSources(
      'security/confidentiality/response-schemas',
      async () => {
        const { RESPONSE_SCHEMAS_RULES, checkResponseSchemas } =
          await import('#/security/confidentiality/response-schemas/response-schemas/response-schemas')

        return {
          rules: RESPONSE_SCHEMAS_RULES,
          check: (input, root) =>
            checkResponseSchemas({ ...input, packages: readPackageManifests(root) }),
        }
      },
      scope,
      { byText: (text) => /APP_INTERCEPTOR|useGlobalInterceptors/.test(text) },
    ),
  },
  'compatibility/interoperability/body-coercion': {
    tier: 'relevant',
    appliesTo: (_applied, packages) => packages.some(declaresNest),
    run: fromSources(
      'compatibility/interoperability/body-coercion',
      async () => {
        const { BODY_COERCION_RULES, checkBodyCoercion } =
          await import('#/compatibility/interoperability/body-coercion/body-coercion/body-coercion')

        return { rules: BODY_COERCION_RULES, check: checkBodyCoercion }
      },
      scope,
    ),
  },
  'interaction-capability/learnability/command-grammar': {
    tier: 'relevant',
    appliesTo: shipsCommandLine,
    run: async (root, packages) => {
      const { COMMAND_GRAMMAR_RULES, checkCommandGrammar } =
        await import('#/interaction-capability/learnability/command-grammar/command-grammar/command-grammar')
      const name = 'interaction-capability/learnability/command-grammar'
      const list = readPendingList(root, getPendingListPath(name), name, COMMAND_GRAMMAR_RULES)

      return withListFailures(list.failures, checkCommandGrammar(root, list.entries, packages))
    },
  },
  'interaction-capability/user-assistance/fault-fixes': {
    tier: 'relevant',
    appliesTo: shipsCommandLine,
    run: async (root, packages) => {
      const { FAULT_FIXES_RULES, checkFaultFixes } =
        await import('#/interaction-capability/user-assistance/fault-fixes/fault-fixes/fault-fixes')
      const name = 'interaction-capability/user-assistance/fault-fixes'
      const list = readPendingList(root, getPendingListPath(name), name, FAULT_FIXES_RULES)

      return withListFailures(list.failures, checkFaultFixes(root, list.entries, packages))
    },
  },
  'interaction-capability/user-error-protection/destructive-action': {
    tier: 'key',
    appliesTo: shipsCommandLine,
    run: async (root, packages) => {
      const { DESTRUCTIVE_ACTION_RULES, checkDestructiveAction } =
        await import('#/interaction-capability/user-error-protection/destructive-action/destructive-action/destructive-action')
      const name = 'interaction-capability/user-error-protection/destructive-action'
      const list = readPendingList(root, getPendingListPath(name), name, DESTRUCTIVE_ACTION_RULES)

      return withListFailures(list.failures, checkDestructiveAction(root, list.entries, packages))
    },
  },
  'flexibility/installability/published-manifest': {
    tier: 'key',
    appliesTo: publishesEntries,
    run: async (root, packages) => {
      const { PUBLISHED_MANIFEST_RULES, checkPublishedManifest } =
        await import('#/flexibility/installability/published-manifest/published-manifest/published-manifest')
      const name = 'flexibility/installability/published-manifest'
      const list = readPendingList(root, getPendingListPath(name), name, PUBLISHED_MANIFEST_RULES)

      return withListFailures(list.failures, checkPublishedManifest(root, list.entries, packages))
    },
  },
})

/**
 * The checks of a project.
 *
 * @param config - The project's configuration, as its schema parsed it.
 * @param scope - A scoped run's folders, each from the root: the workspace graph is built for them
 * alone.
 * @returns One check per function fitness ships, in the order FUNCTION_NAMES lists them.
 */
export const composeChecks = (
  config: FitnessConfig,
  scope?: ReadonlyArray<string>,
): Array<Check> => {
  const composed = getComposed(config, scope)

  return FUNCTION_NAMES.map((name) => ({ name, installed: isInstalled(name), ...composed[name] }))
}

/**
 * The check of one function of a project.
 *
 * @param config - The project's configuration, as its schema parsed it.
 * @param name - The function.
 */
export const composeCheck = (config: FitnessConfig, name: FunctionName): Check => ({
  name,
  ...getComposed(config, undefined)[name],
})

/** Each function's decisions file, from the functions' source folder: where its last review is. */
export const DECISIONS_BY_FUNCTION = {
  'maintainability/modularity/slice-layout':
    'maintainability/modularity/slice-layout/slice-layout/slice-layout.decisions.json',
  'maintainability/modularity/cohesion':
    'maintainability/modularity/cohesion/cohesion/cohesion.decisions.json',
  'maintainability/modularity/workspace-architecture':
    'maintainability/modularity/workspace-architecture/workspace-architecture/workspace-architecture.decisions.json',
  'maintainability/modularity/package-contract':
    'maintainability/modularity/package-contract/package-contract/package-contract.decisions.json',
  'maintainability/analysability/naming':
    'maintainability/analysability/naming/naming-rules/naming-rules.decisions.json',
  'requirements/traceability/test-names':
    'requirements/traceability/test-names/test-names/test-names.decisions.json',
  'requirements/traceability/contract-reference':
    'requirements/traceability/contract-reference/contract-reference/contract-reference.decisions.json',
  'security/authenticity/session-identity':
    'security/authenticity/session-identity/session-identity/session-identity.decisions.json',
  'security/confidentiality/owner-scoped-queries':
    'security/confidentiality/owner-scoped-queries/owner-scoped-queries/owner-scoped-queries.decisions.json',
  'maintainability/analysability/decorated-handlers':
    'maintainability/analysability/decorated-handlers/decorated-handlers/decorated-handlers.decisions.json',
  'delivery/verification/stryker-sandbox-removal':
    'delivery/verification/stryker-sandbox-removal/stryker-sandbox-removal/stryker-sandbox-removal.decisions.json',
  'delivery/verification/stryker-signal-cleanup':
    'delivery/verification/stryker-signal-cleanup/stryker-signal-cleanup/stryker-signal-cleanup.decisions.json',
  'delivery/verification/uuid-version':
    'delivery/verification/uuid-version/uuid-version/uuid-version.decisions.json',
  'delivery/verification/arbitrary-filter':
    'delivery/verification/arbitrary-filter/arbitrary-filter/arbitrary-filter.decisions.json',
  'delivery/verification/mutation-scope':
    'delivery/verification/mutation-scope/mutation-scope/mutation-scope.decisions.json',
  'security/integrity/project-purity':
    'security/integrity/project-purity/project-purity/project-purity.decisions.json',
  'security/integrity/evolve-purity':
    'security/integrity/evolve-purity/evolve-purity/evolve-purity.decisions.json',
  'maintainability/analysability/fixture-exports':
    'maintainability/analysability/fixture-exports/fixture-exports/fixture-exports.decisions.json',
  'maintainability/testability/injected-time':
    'maintainability/testability/injected-time/injected-time/injected-time.decisions.json',
  'security/integrity/pure-assign':
    'security/integrity/pure-assign/pure-assign/pure-assign.decisions.json',
  'performance-efficiency/time-behaviour/root-dependencies':
    'performance-efficiency/time-behaviour/root-dependencies/root-dependencies/root-dependencies.decisions.json',
  'compliance/licence/open-source-dependencies':
    'compliance/licence/open-source-dependencies/open-source-dependencies/open-source-dependencies.decisions.json',
  'maintainability/analysability/error-class-names':
    'maintainability/analysability/error-class-names/error-class-names/error-class-names.decisions.json',
  'security/integrity/negative-space-test':
    'security/integrity/negative-space-test/negative-space-test/negative-space-test.decisions.json',
  'reliability/fault-tolerance/version-conflict-guard':
    'reliability/fault-tolerance/version-conflict-guard/version-conflict-guard/version-conflict-guard.decisions.json',
  'delivery/verification/property-time-limit':
    'delivery/verification/property-time-limit/property-time-limit/property-time-limit.decisions.json',
  'delivery/verification/invariant-coverage':
    'delivery/verification/invariant-coverage/invariant-coverage/invariant-coverage.decisions.json',
  'security/integrity/replay-oracle-test':
    'security/integrity/replay-oracle-test/replay-oracle-test/replay-oracle-test.decisions.json',
  'maintainability/analysability/nest-logger-errors':
    'maintainability/analysability/nest-logger-errors/nest-logger-errors/nest-logger-errors.decisions.json',
  'maintainability/analysability/health-filter-path':
    'maintainability/analysability/health-filter-path/health-filter-path/health-filter-path.decisions.json',
  'maintainability/analysability/fastify-route-template':
    'maintainability/analysability/fastify-route-template/fastify-route-template/fastify-route-template.decisions.json',
  'reliability/recoverability/processor-start':
    'reliability/recoverability/processor-start/processor-start/processor-start.decisions.json',
  'reliability/recoverability/processor-checkpoints':
    'reliability/recoverability/processor-checkpoints/processor-checkpoints/processor-checkpoints.decisions.json',
  'security/integrity/strict-request-schemas':
    'security/integrity/strict-request-schemas/strict-request-schemas/strict-request-schemas.decisions.json',
  'security/integrity/origin-check':
    'security/integrity/origin-check/origin-check/origin-check.decisions.json',
  'reliability/fault-tolerance/url-refinement':
    'reliability/fault-tolerance/url-refinement/url-refinement/url-refinement.decisions.json',
  'maintainability/analysability/opentelemetry-setup':
    'maintainability/analysability/opentelemetry-setup/opentelemetry-setup/opentelemetry-setup.decisions.json',
  'security/integrity/controller-routes':
    'security/integrity/controller-routes/controller-routes/controller-routes.decisions.json',
  'compatibility/interoperability/problem-details-filter':
    'compatibility/interoperability/problem-details-filter/problem-details-filter/problem-details-filter.decisions.json',
  'reliability/faultlessness/decorator-flags':
    'reliability/faultlessness/decorator-flags/decorator-flags/decorator-flags.decisions.json',
  'compatibility/interoperability/openapi-schema':
    'compatibility/interoperability/openapi-schema/openapi-schema/openapi-schema.decisions.json',
  'reliability/faultlessness/manifest-import':
    'reliability/faultlessness/manifest-import/manifest-import/manifest-import.decisions.json',
  'flexibility/installability/engine-range':
    'flexibility/installability/engine-range/engine-range/engine-range.decisions.json',
  'security/integrity/event-store-migration':
    'security/integrity/event-store-migration/event-store-migration/event-store-migration.decisions.json',
  'flexibility/installability/emmett-esdb-client':
    'flexibility/installability/emmett-esdb-client/emmett-esdb-client/emmett-esdb-client.decisions.json',
  'reliability/faultlessness/anchored-manifest-path':
    'reliability/faultlessness/anchored-manifest-path/anchored-manifest-path/anchored-manifest-path.decisions.json',
  'maintainability/analysability/partitioned-table-size':
    'maintainability/analysability/partitioned-table-size/partitioned-table-size/partitioned-table-size.decisions.json',
  'maintainability/analysability/sql-query-receiver':
    'maintainability/analysability/sql-query-receiver/sql-query-receiver/sql-query-receiver.decisions.json',
  'maintainability/analysability/catalog-query-schema':
    'maintainability/analysability/catalog-query-schema/catalog-query-schema/catalog-query-schema.decisions.json',
  'reliability/faultlessness/vacuum-threshold-version':
    'reliability/faultlessness/vacuum-threshold-version/vacuum-threshold-version/vacuum-threshold-version.decisions.json',
  'maintainability/modularity/schema-ownership':
    'maintainability/modularity/schema-ownership/schema-ownership/schema-ownership.decisions.json',
  'maintainability/modularity/slice-independence':
    'maintainability/modularity/slice-independence/slice-independence/slice-independence.decisions.json',
  'maintainability/modularity/slice-joins':
    'maintainability/modularity/slice-joins/slice-joins/slice-joins.decisions.json',
  'maintainability/modularity/write-path-reads':
    'maintainability/modularity/write-path-reads/write-path-reads/write-path-reads.decisions.json',
  'maintainability/modularity/table-consumers':
    'maintainability/modularity/table-consumers/table-consumers/table-consumers.decisions.json',
  'reliability/faultlessness/projector-registry':
    'reliability/faultlessness/projector-registry/projector-registry/projector-registry.decisions.json',
  'security/confidentiality/personal-data-columns':
    'security/confidentiality/personal-data-columns/personal-data-columns/personal-data-columns.decisions.json',
  'security/confidentiality/erasure-handlers':
    'security/confidentiality/erasure-handlers/erasure-handlers/erasure-handlers.decisions.json',
  'security/integrity/production-build':
    'security/integrity/production-build/production-build/production-build.decisions.json',
  'maintainability/analysability/adr-template':
    'maintainability/analysability/adr-template/adr-template/adr-template.decisions.json',
  'delivery/verification/vitest-membership':
    'delivery/verification/vitest-membership/vitest-membership/vitest-membership.decisions.json',
  'maintainability/modularity/package-exports':
    'maintainability/modularity/package-exports/package-exports/package-exports.decisions.json',
  'delivery/verification/stryker-static-mutants':
    'delivery/verification/stryker-static-mutants/stryker-static-mutants/stryker-static-mutants.decisions.json',
  'delivery/continuous-integration/mutation-matrix':
    'delivery/continuous-integration/mutation-matrix/mutation-matrix/mutation-matrix.decisions.json',
  'delivery/continuous-integration/pre-commit-reach':
    'delivery/continuous-integration/pre-commit-reach/pre-commit-reach/pre-commit-reach.decisions.json',
  'maintainability/analysability/root-documents':
    'maintainability/analysability/root-documents/root-documents/root-documents.decisions.json',
  'compliance/licence/licence-file':
    'compliance/licence/licence-file/licence-file/licence-file.decisions.json',
  'delivery/configuration-management/generated-files':
    'delivery/configuration-management/generated-files/generated-files/generated-files.decisions.json',
  'security/confidentiality/event-personal-data':
    'security/confidentiality/event-personal-data/event-personal-data/event-personal-data.decisions.json',
  'reliability/fault-tolerance/reactor-commands':
    'reliability/fault-tolerance/reactor-commands/reactor-commands/reactor-commands.decisions.json',
  'reliability/faultlessness/unhandled-event':
    'reliability/faultlessness/unhandled-event/unhandled-event/unhandled-event.decisions.json',
  'reliability/availability/partition-detach':
    'reliability/availability/partition-detach/partition-detach/partition-detach.decisions.json',
  'reliability/faultlessness/statement-alone':
    'reliability/faultlessness/statement-alone/statement-alone/statement-alone.decisions.json',
  'performance-efficiency/resource-utilization/collector-query-cost':
    'performance-efficiency/resource-utilization/collector-query-cost/collector-query-cost/collector-query-cost.decisions.json',
  'maintainability/analysability/manual-vacuum-alert':
    'maintainability/analysability/manual-vacuum-alert/manual-vacuum-alert/manual-vacuum-alert.decisions.json',
  'maintainability/analysability/vacuum-horizon-metric':
    'maintainability/analysability/vacuum-horizon-metric/vacuum-horizon-metric/vacuum-horizon-metric.decisions.json',
  'reliability/faultlessness/statistics-flush':
    'reliability/faultlessness/statistics-flush/statistics-flush/statistics-flush.decisions.json',
  'delivery/configuration-management/verified-emmett-version':
    'delivery/configuration-management/verified-emmett-version/verified-emmett-version/verified-emmett-version.decisions.json',
  'security/integrity/stream-sentinel':
    'security/integrity/stream-sentinel/stream-sentinel/stream-sentinel.decisions.json',
  'security/integrity/command-handler-version':
    'security/integrity/command-handler-version/command-handler-version/command-handler-version.decisions.json',
  'security/integrity/session-atomicity':
    'security/integrity/session-atomicity/session-atomicity/session-atomicity.decisions.json',
  'security/integrity/nested-transactions':
    'security/integrity/nested-transactions/nested-transactions/nested-transactions.decisions.json',
  'reliability/faultlessness/processor-consumer':
    'reliability/faultlessness/processor-consumer/processor-consumer/processor-consumer.decisions.json',
  'reliability/faultlessness/shutdown-owner':
    'reliability/faultlessness/shutdown-owner/shutdown-owner/shutdown-owner.decisions.json',
  'compliance/licence/dependency-licence':
    'compliance/licence/dependency-licence/dependency-licence/dependency-licence.decisions.json',
  'delivery/verification/property-equality':
    'delivery/verification/property-equality/property-equality/property-equality.decisions.json',
  'delivery/verification/property-seed':
    'delivery/verification/property-seed/property-seed/property-seed.decisions.json',
  'delivery/verification/exhaustive-arbitrary':
    'delivery/verification/exhaustive-arbitrary/exhaustive-arbitrary/exhaustive-arbitrary.decisions.json',
  'security/integrity/pure-rehydration':
    'security/integrity/pure-rehydration/pure-rehydration/pure-rehydration.decisions.json',
  'security/integrity/replayable-machine':
    'security/integrity/replayable-machine/replayable-machine/replayable-machine.decisions.json',
  'maintainability/modifiability/xstate-test-dependency':
    'maintainability/modifiability/xstate-test-dependency/xstate-test-dependency/xstate-test-dependency.decisions.json',
  'maintainability/modularity/error-parents':
    'maintainability/modularity/error-parents/error-parents/error-parents.decisions.json',
  'maintainability/modularity/error-files':
    'maintainability/modularity/error-files/error-files/error-files.decisions.json',
  'maintainability/modularity/environment-reads':
    'maintainability/modularity/environment-reads/environment-reads/environment-reads.decisions.json',
  'security/integrity/database-clients':
    'security/integrity/database-clients/database-clients/database-clients.decisions.json',
  'delivery/verification/no-snapshots':
    'delivery/verification/no-snapshots/no-snapshots/no-snapshots.decisions.json',
  'security/integrity/request-validation':
    'security/integrity/request-validation/request-validation/request-validation.decisions.json',
  'compatibility/interoperability/exception-error-code':
    'compatibility/interoperability/exception-error-code/exception-error-code/exception-error-code.decisions.json',
  'reliability/faultlessness/route-conflicts':
    'reliability/faultlessness/route-conflicts/route-conflicts/route-conflicts.decisions.json',
  'security/confidentiality/response-schemas':
    'security/confidentiality/response-schemas/response-schemas/response-schemas.decisions.json',
  'compatibility/interoperability/body-coercion':
    'compatibility/interoperability/body-coercion/body-coercion/body-coercion.decisions.json',
  'interaction-capability/learnability/command-grammar':
    'interaction-capability/learnability/command-grammar/command-grammar/command-grammar.decisions.json',
  'interaction-capability/user-assistance/fault-fixes':
    'interaction-capability/user-assistance/fault-fixes/fault-fixes/fault-fixes.decisions.json',
  'interaction-capability/user-error-protection/destructive-action':
    'interaction-capability/user-error-protection/destructive-action/destructive-action/destructive-action.decisions.json',
  'flexibility/installability/published-manifest':
    'flexibility/installability/published-manifest/published-manifest/published-manifest.decisions.json',
} as const satisfies Record<FunctionName, string>
