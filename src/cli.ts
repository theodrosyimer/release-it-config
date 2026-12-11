#!/usr/bin/env node
/**
 * The command line, run at the project's root: the folder it runs in is the project. Its command,
 * its options, its output and its exit codes are `COMMAND_LINE` (`release/contracts/command-line.ts`),
 * which the contract records: written once, there. The versions it writes are its own package's:
 * its version, and the release-it and changelog plugin it releases itself with.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { z } from "zod";

import { COMMAND_LINE } from "#/release/contracts/command-line";
import { RELEASE_TARGET_NAMES, type ReleaseTarget } from "#/release/contracts/release-targets";
import { GitCliRepository } from "#/release/infrastructure/git/git-cli-repository";
import { PnpmNpmRegistry } from "#/release/infrastructure/npm/pnpm-npm-registry";
import { PnpmWorkspace } from "#/release/infrastructure/pnpm/pnpm-workspace";
import { NodeProject } from "#/release/infrastructure/project/node-project";
import type { ReleaseVersions } from "#/release/domain/package-json";
import type { ReleaseWorkflowTemplates } from "#/release/slices/set-up-project/release-workflow";
import type { NpmOutcome } from "#/release/domain/npm-publisher";
import { PublishToNpmHandler } from "#/release/slices/publish-to-npm/publish-to-npm.handler";
import {
  SetUpProjectHandler,
  type GitHooksOutcome,
} from "#/release/slices/set-up-project/set-up-project.handler";

const USAGE = `usage: ${COMMAND_LINE.program} setup ${COMMAND_LINE.commands.setup.arguments} | publish`;

/** What the command prints, where, and the code it exits with. */
type Outcome = { code: number; lines: string[]; stream: "stdout" | "stderr" };

const USAGE_ERROR = { code: 2, lines: [USAGE], stream: "stderr" } as const satisfies Outcome;

/** This package's own files: `src/cli.ts` and `dist/cli.js` both sit one folder below its root. */
const readOwnFile = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const packageManagerSchema = z.string().regex(/^pnpm@\d+\.\d+\.\d+/);

const ownPackageSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  packageManager: packageManagerSchema.optional(),
  devDependencies: z.object({
    "release-it": z.string(),
    "@release-it/conventional-changelog": z.string(),
    "@commitlint/cli": z.string(),
  }),
});

/**
 * The setup's own pnpm: its package.json's `packageManager`, which `pnpm pack` and `pnpm publish`
 * leave out of the package.json they write (pnpm 12.11.2). The published package carries it in
 * `package-manager.txt`, which the `prepack` script writes from package.json.
 */
const readOwnPackageManager = (fromPackageJson: string | undefined): string =>
  fromPackageJson ?? packageManagerSchema.parse(readOwnFile("package-manager.txt").trim());

const readOwnVersions = (): ReleaseVersions => {
  const ownPackage = ownPackageSchema.parse(JSON.parse(readOwnFile("package.json")));
  return {
    releaseIt: ownPackage.devDependencies["release-it"],
    conventionalChangelog: ownPackage.devDependencies["@release-it/conventional-changelog"],
    sharedConfiguration: ownPackage.version,
    packageManager: readOwnPackageManager(ownPackage.packageManager),
    nodeVersion: readOwnFile(".nvmrc").trim(),
    commitlintCli: ownPackage.devDependencies["@commitlint/cli"],
  };
};

const readOwnTemplates = (): ReleaseWorkflowTemplates => ({
  standard: readOwnFile("templates/npm-registry/pnpm11+/release.yml"),
  oxc: readOwnFile("templates/npm-registry/pnpm11+-oxc/release.yml"),
});

const targetSchema = z.enum(RELEASE_TARGET_NAMES);

/** The words given, or none when they are no command's. */
type Words =
  | {
      command: "setup";
      target: ReleaseTarget | undefined;
      after: string | undefined;
      gitHooks: boolean | undefined;
    }
  | { command: "publish" };

const parseWords = (): Words | undefined => {
  const parsed = (() => {
    try {
      return parseArgs({
        allowPositionals: true,
        allowNegative: true,
        options: {
          target: { type: "string" },
          after: { type: "string" },
          "git-hooks": { type: "boolean" },
        },
      });
    } catch {
      return undefined;
    }
  })();
  if (parsed === undefined) return undefined;
  const [command, ...extra] = parsed.positionals;
  if (extra.length > 0) return undefined;
  if (command === "publish")
    return Object.keys(parsed.values).length === 0 ? { command: "publish" } : undefined;
  if (command !== "setup") return undefined;
  const target = targetSchema.optional().safeParse(parsed.values.target);
  if (!target.success) return undefined;
  if (parsed.values.after !== undefined && parsed.values.after.length === 0) return undefined;
  return {
    command: "setup",
    target: target.data,
    after: parsed.values.after,
    gitHooks: parsed.values["git-hooks"],
  };
};

/** What the setup did about the git hooks, one line, from the command line's words. */
const describeGitHooks = (hooks: GitHooksOutcome): string => {
  const words = COMMAND_LINE.gitHooks;
  if (hooks._tag === "Kept") return `${words.Kept} ${hooks.place}`;
  if (hooks._tag === "OptedOut") return words.OptedOut;
  if (hooks._tag === "InPlace") return words.InPlace;
  const written = `${words.Written}: ${hooks.written.join(", ")}`;
  return hooks.removed.length > 0
    ? `${written}; ${words.Removed} ${hooks.removed.join(", ")}`
    : written;
};

/** What was done on npm, one line, from the command line's words. */
const describeNpm = (npm: NpmOutcome): string => {
  const words = COMMAND_LINE.npmOutcomes;
  if (npm._tag === "NotInTerminal") return words.NotInTerminal;
  if (npm._tag === "AlreadyOptedIn") return words.AlreadyOptedIn;
  if (npm._tag === "NoGitHubRepository") return words.NoGitHubRepository;
  if (npm._tag === "NoReleaseYet") return `${npm.packages.join(", ")}: ${words.NoReleaseYet}`;
  if (npm._tag === "NotAtRelease")
    return `${npm.packages.join(", ")}, ${npm.tag}: ${words.NotAtRelease}`;
  if (npm._tag === "Failed") return `${npm.step}: ${words.Failed}`;
  const packages = npm.packages.join(", ");
  const published =
    npm.published === undefined ? "" : `published ${packages} at ${npm.published}, then `;
  const removed =
    npm.removedPlaceholders.length > 0
      ? `, then ${words.RemovedPlaceholder}: ${npm.removedPlaceholders.join(", ")}`
      : "";
  return `${published}${words.Trusted} (${packages}, ${npm.repository})${removed}`;
};

const isInTerminal = (): boolean => process.stdin.isTTY === true && process.stdout.isTTY === true;

const runPublish = (root: string): Outcome => {
  const answer = new PublishToNpmHandler(
    new NodeProject(root),
    new GitCliRepository(root),
    new PnpmNpmRegistry(root),
    new PnpmWorkspace(root),
  ).execute({ interactive: isInTerminal() });
  if (answer._tag === "Refused")
    return { code: 1, lines: [answer.error.message], stream: "stderr" };
  return {
    code: answer.npm._tag === "Failed" ? 3 : 0,
    lines: [`npm: ${describeNpm(answer.npm)}`],
    stream: "stdout",
  };
};

const run = (): Outcome => {
  const words = parseWords();
  if (words === undefined) return USAGE_ERROR;

  const root = process.cwd();
  if (words.command === "publish") return runPublish(root);
  const answer = new SetUpProjectHandler(
    new NodeProject(root),
    new GitCliRepository(root),
    new PnpmNpmRegistry(root),
    new PnpmWorkspace(root),
  ).execute({
    target: words.target,
    after: words.after,
    templates: readOwnTemplates(),
    versions: readOwnVersions(),
    interactive: isInTerminal(),
    gitHooks: words.gitHooks,
  });
  if (answer._tag === "Refused")
    return { code: 1, lines: [answer.error.message], stream: "stderr" };

  const chained = `the release runs after the CI workflow "${answer.chainedAfter}" passes on main`;
  const written =
    answer.written.length > 0
      ? answer.written.map((path) => `wrote ${path}`)
      : ["wrote nothing: the project is already set up"];
  const kept = answer.keptChecks.map(
    (check) => `kept the project's check before a release: ${check}`,
  );
  const byHand = [
    COMMAND_LINE.byHand.install,
    COMMAND_LINE.byHandForTarget[answer.target],
    COMMAND_LINE.byHand.commit,
  ].map((step) => `- ${step}`);
  const npm = answer.npm === undefined ? [] : [`npm: ${describeNpm(answer.npm)}`];
  const monorepo =
    answer.monorepoPackages.length > 0
      ? [`${COMMAND_LINE.monorepoPublishes}: ${answer.monorepoPackages.join(", ")}`]
      : [];
  return {
    code: answer.npm?._tag === "Failed" ? 3 : 0,
    lines: [
      `release target: ${answer.target}`,
      ...monorepo,
      chained,
      ...written,
      ...kept,
      ...(answer.packageManager === undefined
        ? []
        : [`${COMMAND_LINE.packageManagerMoved}: ${answer.packageManager}`]),
      ...(answer.nodeVersion === undefined
        ? []
        : [`${COMMAND_LINE.nodeVersionWritten}: ${answer.nodeVersion}`]),
      describeGitHooks(answer.gitHooks),
      ...npm,
      "What to do by hand:",
      ...byHand,
    ],
    stream: "stdout",
  };
};

// The exit code is set, never forced with process.exit, so the output is written whole first.
const { code, lines, stream } = run();
process[stream].write(lines.map((line) => `${line}\n`).join(""));
process.exitCode = code;
