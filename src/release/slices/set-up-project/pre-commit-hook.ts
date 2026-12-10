/**
 * The pre-commit hook a project without one gets: the `pnpm` checks its CI workflow runs, so a
 * commit CI would refuse never reaches `main` and skips the release chained after CI
 * (renovate-config's `.githooks/pre-commit`, 2026-12-10). `prepare`, which `pnpm install` runs,
 * points git at it. A project that already has a hook keeps it untouched.
 */
import { parse } from "yaml";
import { z } from "zod";

import { PRE_COMMIT_HOOK_PATH } from "#/release/contracts/project-layout";

const workflowStepsSchema = z.looseObject({
  jobs: z
    .record(
      z.string(),
      z.looseObject({
        steps: z.array(z.looseObject({ run: z.unknown().optional() })).optional(),
      }),
    )
    .optional(),
});

const INSTALL_PATTERN = /^pnpm (install|i|ci)(\s|$)/;

/**
 * A flag that makes a tool rewrite files rather than check them (`prettier --write`,
 * `eslint --fix`): such a step never fails, and in a pre-commit hook it would leave its changes
 * unstaged at every commit (eslint-config's `pnpm run format`, 2026-12-10).
 */
const REWRITE_PATTERN = /(^|\s)--(write|fix)(\s|=|$)/;

/** The package.json script a `pnpm <script>` or `pnpm run <script>` command runs. */
const getScriptName = (command: string): string | undefined => {
  const [, first, second] = command.split(/\s+/);
  return first === "run" ? second : first;
};

const isRewrite = (command: string, scripts: Record<string, string>): boolean => {
  const script = scripts[getScriptName(command) ?? ""] ?? "";
  return REWRITE_PATTERN.test(command) || REWRITE_PATTERN.test(script);
};

/**
 * The single-line `pnpm` checks a CI workflow runs, each once, in order: its installs and its
 * steps that rewrite files left out, a script's own command read from package.json's `scripts`.
 */
export const getCiChecks = (workflowText: string, scripts: Record<string, string>): string[] => {
  const jobs = workflowStepsSchema.parse(parse(workflowText)).jobs ?? {};
  const commands = Object.values(jobs)
    .flatMap((job) => job.steps ?? [])
    .flatMap((step) => (typeof step.run === "string" ? [step.run.trim()] : []))
    .filter((run) => run.startsWith("pnpm ") && !run.includes("\n") && !INSTALL_PATTERN.test(run))
    .filter((run) => !isRewrite(run, scripts));
  return [...new Set(commands)];
};

export const ENABLE_HOOKS = "git config core.hooksPath .githooks";

/** `prepare` pointing git at `.githooks`, after what the project's own `prepare` already does. */
export const getPrepareScript = (current: string | undefined): string => {
  if (current === undefined || current.trim().length === 0) return ENABLE_HOOKS;
  return current.includes(ENABLE_HOOKS) ? current : `${current} && ${ENABLE_HOOKS}`;
};

export const createPreCommitHook = (ciWorkflowName: string, checks: string[]): string => {
  const lines = checks.map((check, index) =>
    index === checks.length - 1 ? `exec ${check}` : check,
  );
  return [
    "#!/bin/sh",
    `# The checks the CI workflow "${ciWorkflowName}" runs, before a commit rather than after a push:`,
    "# a commit CI would refuse never reaches main, where it would skip the release chained after CI.",
    `# Written by release-it-config setup; ${PRE_COMMIT_HOOK_PATH} is the project's own to change.`,
    '# Enabled by package.json\'s "prepare", which `pnpm install` runs.',
    "set -e",
    ...lines,
    "",
  ].join("\n");
};
