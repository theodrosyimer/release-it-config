/**
 * The project's package.json at the boundary: what the setup reads from it (the release target,
 * the version, the scripts and tools it has), and the scripts and development dependencies it
 * adds. Every other field is kept as it is.
 */
import { z } from "zod";

import { NPM_REGISTRY_URL, type ReleaseTarget } from "#/release/contracts/release-targets";
import { SHARED_CONFIGURATION } from "#/release/contracts/shared-configuration";

const dependenciesSchema = z.record(z.string(), z.string()).optional();

export const packageJsonSchema = z.looseObject({
  name: z.string().optional(),
  version: z.string().optional(),
  packageManager: z.string().optional(),
  private: z.boolean().optional(),
  engines: z.looseObject({ vscode: z.string().optional() }).optional(),
  publishConfig: z.looseObject({ registry: z.string().optional() }).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  dependencies: dependenciesSchema,
  devDependencies: dependenciesSchema,
  "release-it": z.unknown().optional(),
  "simple-git-hooks": z.unknown().optional(),
});

export type PackageJson = z.infer<typeof packageJsonSchema>;

/** package.json as written, every field in its own order: a Zod object puts its known keys first. */
const rawPackageJsonSchema = z.record(z.string(), z.unknown());

export type ProjectPackageJson = {
  /** What the setup reads. */
  fields: PackageJson;
  /** What the setup writes back, its keys in the project's order. */
  raw: Record<string, unknown>;
};

/** The exact versions the setup writes: release-it's, its changelog plugin's, the shared configuration's. */
export type ReleaseVersions = {
  releaseIt: string;
  conventionalChangelog: string;
  sharedConfiguration: string;
};

const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, "");

export const parsePackageJson = (text: string): ProjectPackageJson => {
  const json: unknown = JSON.parse(text);
  return { fields: packageJsonSchema.parse(json), raw: rawPackageJsonSchema.parse(json) };
};

/**
 * The release target package.json tells: a VS Code extension's Marketplace, or the GitHub release
 * alone. npm is never read from it: publishing to npm is opt-in (AGENTS.md).
 */
export const readTarget = (packageJson: PackageJson): ReleaseTarget =>
  packageJson.engines?.vscode === undefined ? "github-release" : "vscode-marketplace";

/** The registry package.json publishes to when it names one other than npm's. */
export const findOtherRegistry = (packageJson: PackageJson): string | undefined => {
  const registry = packageJson.publishConfig?.registry;
  if (registry === undefined) return undefined;
  return withoutTrailingSlash(registry) === withoutTrailingSlash(NPM_REGISTRY_URL)
    ? undefined
    : registry;
};

/**
 * pnpm's major version `packageManager` names; none when it names no pnpm. The release workflow's
 * `pnpm/action-setup` reads the version from it, and its `pnpm ci` needs pnpm 11: pnpm 10.33.0
 * answers `ERR_PNPM_CI_NOT_IMPLEMENTED` (measured 2026-12-10).
 */
export const getPnpmMajor = (packageJson: PackageJson): number | undefined => {
  const major = /^pnpm@(\d+)\./.exec(packageJson.packageManager ?? "")?.[1];
  return major === undefined ? undefined : Number(major);
};

/** The first pnpm whose `pnpm ci` runs. */
export const PNPM_CI_MAJOR = 11;

/** Whether the project installs a tool, as a dependency or a development dependency. */
export const hasDependency = (packageJson: PackageJson, name: string): boolean =>
  packageJson.dependencies?.[name] !== undefined ||
  packageJson.devDependencies?.[name] !== undefined;

export const hasScript = (packageJson: PackageJson, name: string): boolean =>
  packageJson.scripts?.[name] !== undefined;

/** Code-unit order, so the written file does not depend on the runtime's collation. */
const sortByKey = (record: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(record).sort(([left], [right]) => (left < right ? -1 : 1)));

/** package.json with the release scripts and release-it's development dependencies, at exact versions. */
export const addReleaseSetup = (
  { fields, raw }: ProjectPackageJson,
  versions: ReleaseVersions,
  prepare: string | undefined,
): string => {
  const updated = {
    ...raw,
    scripts: {
      ...fields.scripts,
      ...(prepare !== undefined && { prepare }),
      release: "release-it",
      "release:dry": "release-it --dry-run",
    },
    devDependencies: sortByKey({
      ...fields.devDependencies,
      "@release-it/conventional-changelog": versions.conventionalChangelog,
      [SHARED_CONFIGURATION.packageName]: versions.sharedConfiguration,
      "release-it": versions.releaseIt,
    }),
  };
  return `${JSON.stringify(updated, null, 2)}\n`;
};
