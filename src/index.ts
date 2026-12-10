/**
 * The package's public contract: what a project can do with the setup, and nothing of how it
 * works inside. The setup is used through its command line (`COMMAND_LINE`); the release targets,
 * the shared configuration a project extends, and the paths it reads and writes are what a project
 * holds.
 */
export * from "#/release/contracts/command-line";
export * from "#/release/contracts/get-contract-json-schemas";
export * from "#/release/contracts/project-layout";
export * from "#/release/contracts/release-targets";
export * from "#/release/contracts/shared-configuration";
