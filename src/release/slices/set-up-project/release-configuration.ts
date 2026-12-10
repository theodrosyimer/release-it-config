/**
 * The project's `.release-it.json`: it extends the shared configuration of its target, its first
 * `before:init` hook stops a release whose shared configuration is not installed, and it keeps the
 * project's own checks. An `echo` and `git pull` are never kept (AGENTS.md, "No `echo` hook and no
 * `git pull`"); every other setting is the shared configuration's.
 */
import { z } from "zod";

import type { ReleaseTarget } from "#/release/contracts/release-targets";
import { getGuardHook, SHARED_CONFIGURATION } from "#/release/contracts/shared-configuration";
import { toJsonText } from "#/release/slices/set-up-project/json-text";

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
  /**
   * A monorepo publishing to npm: after release-it bumps the root, every workspace package takes
   * the same version, which the release commit carries (measured with release-it 21.1.3 and pnpm
   * 12.11.2 in a scratch workspace, 2026-12-10).
   */
  isMonorepo: boolean;
  /** The line width the project's formatter prints JSON at, so its format check accepts the file. */
  printWidth: number;
};

/** The hook that gives every workspace package the root's new version; `pnpm -r` leaves the root out. */
export const MONOREPO_VERSION_HOOK = "pnpm -r exec npm pkg set version=${version}";

export const createReleaseConfiguration = ({
  target,
  releaseItMajor,
  projectChecks,
  isMonorepo,
  printWidth,
}: ReleaseConfigurationOptions): string => {
  const configuration = {
    $schema: `https://unpkg.com/release-it@${releaseItMajor}/schema/release-it.json`,
    extends: SHARED_CONFIGURATION.extendsPaths[target],
    hooks: {
      "before:init": [getGuardHook(target), ...projectChecks],
      ...(isMonorepo && { "after:bump": [MONOREPO_VERSION_HOOK] }),
    },
  };
  return toJsonText(configuration, printWidth);
};
