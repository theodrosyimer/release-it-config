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

/** The single-line `pnpm` commands a CI workflow runs, its installs left out, each once, in order. */
export const getCiChecks = (workflowText: string): string[] => {
  const jobs = workflowStepsSchema.parse(parse(workflowText)).jobs ?? {};
  const commands = Object.values(jobs)
    .flatMap((job) => job.steps ?? [])
    .flatMap((step) => (typeof step.run === "string" ? [step.run.trim()] : []))
    .filter((run) => run.startsWith("pnpm ") && !run.includes("\n") && !INSTALL_PATTERN.test(run));
  return [...new Set(commands)];
};

/** A command as one single-quoted shell word, whatever quotes it holds. */
const quoteForShell = (command: string): string => `'${command.replaceAll("'", `'\\''`)}'`;

/**
 * Runs each check and refuses the commit when one changed a tracked file: a step that rewrites
 * files (a formatter's write mode) never fails in CI, and here it would leave its changes unstaged
 * (eslint-config's `pnpm run format`, `prettier --write`, 2026-12-10). It compares the changes not
 * staged before and after each check, so the ones already there are left alone.
 */
const CHECK_FUNCTION = [
  "fingerprint() { git diff --binary | git hash-object --stdin; }",
  "check() {",
  "  before=$(fingerprint)",
  '  sh -c "$1"',
  '  if [ "$(fingerprint)" != "$before" ]; then',
  '    echo "pre-commit: \\`$1\\` rewrote files: review and stage them, then commit again. CI runs it too, where it never fails: make it a check there (prettier --check, oxfmt --check)." >&2',
  "    exit 1",
  "  fi",
  "}",
];

export const ENABLE_HOOKS = "git config core.hooksPath .githooks";

/** `prepare` pointing git at `.githooks`, after what the project's own `prepare` already does. */
export const getPrepareScript = (current: string | undefined): string => {
  if (current === undefined || current.trim().length === 0) return ENABLE_HOOKS;
  return current.includes(ENABLE_HOOKS) ? current : `${current} && ${ENABLE_HOOKS}`;
};

export const createPreCommitHook = (ciWorkflowName: string, checks: string[]): string =>
  [
    "#!/bin/sh",
    `# The checks the CI workflow "${ciWorkflowName}" runs, before a commit rather than after a push:`,
    "# a commit CI would refuse never reaches main, where it would skip the release chained after CI.",
    "# A check that rewrites a tracked file refuses the commit and names itself.",
    `# Written by release-it-config setup; ${PRE_COMMIT_HOOK_PATH} is the project's own to change.`,
    '# Enabled by package.json\'s "prepare", which `pnpm install` runs.',
    "set -e",
    ...CHECK_FUNCTION,
    ...checks.map((check) => `check ${quoteForShell(check)}`),
    "",
  ].join("\n");
