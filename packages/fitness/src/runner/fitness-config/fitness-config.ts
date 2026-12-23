/**
 * A project's configuration of its fitness functions, `fitness.config.json` at its root, written by
 * the setup (plan.md, the setup command): the values the functions need that no convention
 * derives. It lists no function (AGENTS.md, "Every function runs wherever it applies"). JSON in
 * (the CLIs-for-agents note, §4.1), checked by this schema at the boundary.
 */
import { z } from 'zod'

import type { Characteristic } from '#/runner/check/check'

/** Every function fitness ships, `<characteristic>/<subcharacteristic>/<function>`, in the order a run lists them. */
export const FUNCTION_NAMES = [
  'maintainability/modularity/slice-layout',
  'maintainability/modularity/cohesion',
  'maintainability/modularity/workspace-architecture',
  'maintainability/modularity/package-contract',
  'maintainability/analysability/naming',
  'requirements/traceability/test-names',
  'requirements/traceability/contract-reference',
  'security/authenticity/session-identity',
  'security/confidentiality/owner-scoped-queries',
  'maintainability/analysability/decorated-handlers',
  'delivery/verification/stryker-sandbox-removal',
  'delivery/verification/stryker-signal-cleanup',
  'delivery/verification/uuid-version',
  'delivery/verification/arbitrary-filter',
  'delivery/verification/mutation-scope',
  'security/integrity/project-purity',
  'security/integrity/evolve-purity',
  'maintainability/analysability/fixture-exports',
  'maintainability/testability/injected-time',
  'security/integrity/pure-assign',
  'performance-efficiency/time-behaviour/root-dependencies',
  'compliance/licence/open-source-dependencies',
  'maintainability/analysability/error-class-names',
  'security/integrity/negative-space-test',
  'reliability/fault-tolerance/version-conflict-guard',
  'delivery/verification/property-time-limit',
  'delivery/verification/invariant-coverage',
  'security/integrity/replay-oracle-test',
  'maintainability/analysability/nest-logger-errors',
  'maintainability/analysability/health-filter-path',
  'maintainability/analysability/fastify-route-template',
  'reliability/recoverability/processor-start',
  'reliability/recoverability/processor-checkpoints',
  'security/integrity/strict-request-schemas',
  'security/integrity/origin-check',
  'reliability/fault-tolerance/url-refinement',
  'maintainability/analysability/opentelemetry-setup',
  'security/integrity/controller-routes',
  'compatibility/interoperability/problem-details-filter',
  'reliability/faultlessness/decorator-flags',
  'compatibility/interoperability/openapi-schema',
  'reliability/faultlessness/manifest-import',
  'flexibility/installability/engine-range',
  'security/integrity/event-store-migration',
  'flexibility/installability/emmett-esdb-client',
  'reliability/faultlessness/anchored-manifest-path',
  'maintainability/analysability/partitioned-table-size',
  'maintainability/analysability/sql-query-receiver',
  'maintainability/analysability/catalog-query-schema',
  'reliability/faultlessness/vacuum-threshold-version',
  'maintainability/modularity/schema-ownership',
  'maintainability/modularity/slice-independence',
  'maintainability/modularity/slice-joins',
  'maintainability/modularity/write-path-reads',
  'maintainability/modularity/table-consumers',
  'reliability/faultlessness/projector-registry',
  'security/confidentiality/personal-data-columns',
  'security/confidentiality/erasure-handlers',
  'security/integrity/production-build',
  'maintainability/analysability/adr-template',
  'delivery/verification/vitest-membership',
  'maintainability/modularity/package-exports',
  'delivery/verification/stryker-static-mutants',
  'delivery/continuous-integration/mutation-matrix',
  'delivery/continuous-integration/pre-commit-reach',
  'maintainability/analysability/root-documents',
  'compliance/licence/licence-file',
  'delivery/configuration-management/generated-files',
  'security/confidentiality/event-personal-data',
  'reliability/fault-tolerance/reactor-commands',
  'reliability/faultlessness/unhandled-event',
  'reliability/availability/partition-detach',
  'reliability/faultlessness/statement-alone',
  'performance-efficiency/resource-utilization/collector-query-cost',
  'maintainability/analysability/manual-vacuum-alert',
  'maintainability/analysability/vacuum-horizon-metric',
  'reliability/faultlessness/statistics-flush',
  'delivery/configuration-management/verified-emmett-version',
  'security/integrity/stream-sentinel',
  'security/integrity/command-handler-version',
  'security/integrity/session-atomicity',
  'security/integrity/nested-transactions',
  'reliability/faultlessness/processor-consumer',
  'reliability/faultlessness/shutdown-owner',
  'compliance/licence/dependency-licence',
  'delivery/verification/property-equality',
  'delivery/verification/property-seed',
  'delivery/verification/exhaustive-arbitrary',
  'security/integrity/pure-rehydration',
  'security/integrity/replayable-machine',
  'maintainability/modifiability/xstate-test-dependency',
  'maintainability/modularity/error-parents',
  'maintainability/modularity/error-files',
  'maintainability/modularity/environment-reads',
  'security/integrity/database-clients',
  'delivery/verification/no-snapshots',
  'security/integrity/request-validation',
  'compatibility/interoperability/exception-error-code',
  'reliability/faultlessness/route-conflicts',
  'security/confidentiality/response-schemas',
  'compatibility/interoperability/body-coercion',
  'interaction-capability/learnability/command-grammar',
  'interaction-capability/user-assistance/fault-fixes',
  'interaction-capability/user-error-protection/destructive-action',
  'flexibility/installability/published-manifest',
] as const satisfies ReadonlyArray<FunctionNameShape>

export type FunctionName = (typeof FUNCTION_NAMES)[number]

// A characteristic of the vocabulary as the two folders of its functions: maintainability/modularity
type CharacteristicFolders<Value> = Value extends `${infer Name}.${infer Sub}`
  ? `${Name}/${Sub}`
  : never

/**
 * The shape of a function's name, `<characteristic>/<subcharacteristic>/<function>`, its first two
 * levels a pair of the vocabulary (prd.json fitness/architecture/function-folders).
 */
export type FunctionNameShape = `${CharacteristicFolders<Characteristic>}/${string}`

/** The file a project's configuration is, from its root. */
export const CONFIGURATION_PATH = 'fitness.config.json'

/**
 * The owner's word on one function for one package, against what its appliesTo reads (AGENTS.md,
 * "Every function runs wherever it applies"): a fact that misleads, such as a bin that writes no
 * file or a command line run by node with no bin.
 */
export const overrideSchema = z
  .strictObject({
    function: z.enum(FUNCTION_NAMES).meta({ description: 'The function the override is about.' }),
    package: z.string().min(1).meta({ description: "The package's folder, from the root." }),
    applies: z
      .boolean()
      .meta({ description: 'Whether the function applies to the package, whatever it holds.' }),
    reason: z
      .string()
      .min(1)
      .meta({ description: 'Why the fact the function reads misleads for this package.' }),
  })
  .meta({ description: 'The owner turning one function on or off for one package.' })

export type Override = z.infer<typeof overrideSchema>

export const fitnessConfigSchema = z
  .strictObject({
    contextHomes: z
      .array(z.string().min(1))
      .min(1)
      .default(['packages/modules/src'])
      .meta({ description: 'The folders holding the bounded contexts, one folder each.' }),
    frontend: z
      .enum(['one-team', 'separate-teams', 'none'])
      .meta({ description: "Who owns the project's frontend." }),
    compositionRoot: z
      .string()
      .min(1)
      .default('apps/api')
      .meta({ description: 'The app composing the contexts.' }),
    layeringRecord: z
      .string()
      .min(1)
      .default('docs/adr/0001-package-layering.md')
      .meta({
        description: 'The record whose first fenced text block declares the package layering.',
      }),
    databaseClientBuilders: z
      .array(z.string().min(1))
      .default([])
      .meta({
        description:
          'The files that may create a database client, each from the root: every other client comes from one of them.',
      }),
    overrides: z
      .array(overrideSchema)
      .default([])
      .meta({
        description:
          "The owner's word on one function for one package, against what its appliesTo reads, each with its reason.",
      }),
  })
  .meta({ description: "A project's configuration of its fitness functions." })

export type FitnessConfig = z.infer<typeof fitnessConfigSchema>

/** A function's pending list, derived from its name so no project names it. */
export const getPendingListPath = (name: FunctionName): string => `fitness/pending/${name}.json`
