/**
 * The contract in a form any language reads: the command line's words, the release targets, the
 * shared configuration a project extends, and where the setup reads and writes in a project, each
 * as plain data. The contract reference is generated from this record alone
 * (rules/package-contract-and-its-reference.md).
 */
import { COMMAND_LINE } from "#/release/contracts/command-line";
import { PROJECT_LAYOUT } from "#/release/contracts/project-layout";
import { RELEASE_TARGETS } from "#/release/contracts/release-targets";
import { SHARED_CONFIGURATION } from "#/release/contracts/shared-configuration";

export const getContractJsonSchemas = () => ({
  commandLine: COMMAND_LINE,
  releaseTargets: RELEASE_TARGETS,
  sharedConfiguration: SHARED_CONFIGURATION,
  projectLayout: PROJECT_LAYOUT,
});
