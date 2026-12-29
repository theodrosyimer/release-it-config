/**
 * The workspace's TypeScript sources (prd.json fitness/runner/read-sources): the .ts and .tsx files
 * git lists under each member pnpm-workspace.yaml names, the ones the functions that parse source
 * read (maintainability/analysability/naming, security/authenticity/session-identity, maintainability/analysability/decorated-handlers,
 * security/confidentiality/owner-scoped-queries, delivery/verification/uuid-version, delivery/verification/arbitrary-filter, security/integrity/project-purity, security/integrity/evolve-purity,
 * maintainability/analysability/fixture-exports, maintainability/testability/injected-time,
 * security/integrity/pure-assign, maintainability/analysability/error-class-names,
 * security/integrity/negative-space-test, reliability/fault-tolerance/version-conflict-guard,
 * delivery/verification/property-time-limit, delivery/verification/invariant-coverage,
 * security/integrity/replay-oracle-test, maintainability/analysability/nest-logger-errors,
 * maintainability/analysability/health-filter-path,
 * maintainability/analysability/fastify-route-template,
 * reliability/recoverability/processor-start,
 * reliability/recoverability/processor-checkpoints,
 * security/integrity/strict-request-schemas,
 * security/integrity/origin-check,
 * reliability/fault-tolerance/url-refinement,
 * maintainability/analysability/opentelemetry-setup,
 * security/integrity/controller-routes,
 * compatibility/interoperability/problem-details-filter,
 * compatibility/interoperability/openapi-schema,
 * reliability/faultlessness/manifest-import,
 * security/integrity/event-store-migration,
 * reliability/faultlessness/anchored-manifest-path,
 * maintainability/modularity/schema-ownership,
 * maintainability/modularity/slice-independence,
 * maintainability/modularity/slice-joins,
 * maintainability/modularity/write-path-reads,
 * maintainability/modularity/table-consumers,
 * reliability/faultlessness/projector-registry,
 * security/confidentiality/personal-data-columns,
 * security/confidentiality/erasure-handlers,
 * security/confidentiality/event-personal-data,
 * reliability/fault-tolerance/reactor-commands,
 * reliability/faultlessness/unhandled-event,
 * reliability/faultlessness/statistics-flush,
 * security/integrity/stream-sentinel,
 * security/integrity/command-handler-version,
 * security/integrity/session-atomicity,
 * security/integrity/nested-transactions,
 * reliability/faultlessness/processor-consumer,
 * reliability/faultlessness/shutdown-owner,
 * delivery/verification/property-equality,
 * delivery/verification/property-seed,
 * delivery/verification/exhaustive-arbitrary,
 * security/integrity/pure-rehydration,
 * security/integrity/replayable-machine,
 * maintainability/modularity/error-parents,
 * maintainability/modularity/error-files,
 * maintainability/modularity/environment-reads,
 * security/integrity/database-clients,
 * delivery/verification/no-snapshots,
 * security/integrity/request-validation,
 * compatibility/interoperability/exception-error-code,
 * reliability/faultlessness/route-conflicts,
 * security/confidentiality/response-schemas,
 * compatibility/interoperability/body-coercion,
 * security/integrity/security-hook-order,
 * security/confidentiality/request-serializer,
 * maintainability/analysability/telemetry-preload,
 * security/confidentiality/sentry-options,
 * reliability/fault-tolerance/client-bounds,
 * reliability/faultlessness/stop-timeout,
 * maintainability/modularity/layer-conventions,
 * maintainability/modularity/contract-boundary,
 * maintainability/modularity/context-independence,
 * maintainability/modularity/workspace-architecture,
 * performance-efficiency/time-behaviour/api-thread,
 * maintainability/modifiability/infrastructure-limits,
 * delivery/verification/test-data).
 */

import { join } from 'node:path'

import { dropCopies } from '#/helpers/copy-marker/copy-marker'
import { listFilesOnDisk } from '#/helpers/list-files-on-disk/list-files-on-disk'
import { readText as readTextOnce } from '#/helpers/read-text/read-text'
import { readWorkspacePackages } from '#/helpers/read-workspace-packages/read-workspace-packages'

/** A source file of the project, its path from the project's root and its text. */
export type Source = { readonly path: string; readonly text: string }

/** The extensions of a TypeScript source. */
const SOURCE_EXTENSIONS = ['.ts', '.tsx']

/**
 * The workspace's TypeScript sources.
 *
 * @param root - The workspace's root, holding `pnpm-workspace.yaml`, inside a git work tree.
 * @param includes - Whether a source's path is one to read; every one by default.
 * @param readText - How a file's text is read: a port, so a test can count the files read.
 * @returns Each source, its path from the root and its text, in code-unit order of the paths.
 */
export const readSources = (
  root: string,
  includes: (path: string) => boolean = () => true,
  readText: (file: string) => string = readTextOnce,
): Array<Source> => {
  // A single package's root, at `.`, holds every file
  const members = readWorkspacePackages(root).map(({ path }) => (path === '.' ? '' : `${path}/`))
  // Less the setup's copy, which a single package's root holds
  const files = dropCopies(listFilesOnDisk(root))

  return (
    files
      .filter((path) => members.some((member) => path.startsWith(member)))
      .filter((path) => SOURCE_EXTENSIONS.some((extension) => path.endsWith(extension)))
      // A path is filtered before its text is read: a scoped run reads no file outside its scope
      .filter(includes)
      .toSorted()
      .map((path) => ({ path, text: readText(join(root, path)) }))
  )
}
