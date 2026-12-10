/**
 * The project's `.release-it.json`: it extends the shared configuration of its target, its first
 * `before:init` hook stops a release whose shared configuration is not installed, and it keeps the
 * project's own checks. An `echo` and `git pull` are never kept (AGENTS.md, "No `echo` hook and no
 * `git pull`"); every other setting is the shared configuration's.
 */
import { z } from "zod";

import type { ReleaseTarget } from "#/release/contracts/release-targets";
import { getGuardHook, SHARED_CONFIGURATION } from "#/release/contracts/shared-configuration";

const hookSchema = z.union([z.string(), z.array(z.string())]).optional();

const releaseConfigurationSchema = z.looseObject({
  hooks: z.looseObject({ "before:init": hookSchema }).optional(),
});

const GUARD_PREFIX = `test -f node_modules/${SHARED_CONFIGURATION.packageName}/`;

const isProjectCheck = (hook: string): boolean =>
  !hook.startsWith("echo ") && hook !== "git pull" && !hook.startsWith(GUARD_PREFIX);

/** The project's own `before:init` checks in its current `.release-it.json`, none when it has none. */
export const getProjectChecks = (text: string | undefined): string[] => {
  if (text === undefined) return [];
  const hooks = releaseConfigurationSchema.parse(JSON.parse(text)).hooks?.["before:init"];
  if (hooks === undefined) return [];
  const all = typeof hooks === "string" ? [hooks] : hooks;
  return all.filter(isProjectCheck);
};

export type ReleaseConfigurationOptions = {
  target: ReleaseTarget;
  /** release-it's major version, which names the schema the file declares. */
  releaseItMajor: string;
  projectChecks: string[];
};

export const createReleaseConfiguration = ({
  target,
  releaseItMajor,
  projectChecks,
}: ReleaseConfigurationOptions): string => {
  const configuration = {
    $schema: `https://unpkg.com/release-it@${releaseItMajor}/schema/release-it.json`,
    extends: SHARED_CONFIGURATION.extendsPaths[target],
    hooks: { "before:init": [getGuardHook(target), ...projectChecks] },
  };
  return `${JSON.stringify(configuration, null, 2)}\n`;
};
