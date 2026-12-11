/**
 * The project's git hooks, in git's own hooks folder (owner, 2026-12-11: husky is no longer
 * maintained, and git's `core.hooksPath` is all it set): lint-staged before a commit, commitlint
 * on its message. lint-staged and its configuration are `oxc-config setup`'s,
 * so the pre-commit hook runs it only where it is installed, wherever its configuration is held
 * (`lint-staged.config.mjs`, package.json's `lint-staged` key…); commitlint's configuration is the
 * shared one this package ships (`commitlint.config.js`), whose types are the release
 * configuration's own.
 */
import { HOOKS_FOLDER } from "#/release/contracts/project-layout";
import { SHARED_CONFIGURATION } from "#/release/contracts/shared-configuration";

/** The folder husky 9 points git's `core.hooksPath` at: a project whose hooks are husky's. */
export const HUSKY_HOOKS_PATH = ".husky/_";

export const PRE_COMMIT_HOOK = [
  "# lint-staged formats and lints the staged files, as its configuration says (oxc-config setup",
  "# installs it with its configuration); a project without lint-staged commits without it.",
  "# Written by release-it-config setup; the project's own to change.",
  "if [ -x node_modules/.bin/lint-staged ]; then pnpm exec lint-staged; fi",
  "",
].join("\n");

export const COMMIT_MESSAGE_HOOK = [
  "# commitlint refuses a message the shared commitlint configuration refuses: only the commit",
  "# types the release knows, and the owner's header and body rules.",
  "# Written by release-it-config setup; the project's own to change.",
  'pnpm exec commitlint --edit "$1"',
  "",
].join("\n");

export const COMMITLINT_CONFIGURATION = `export default { extends: ['./node_modules/${SHARED_CONFIGURATION.packageName}/commitlint.config.js'] }\n`;

/** What points git at the hooks folder: one command, run by `prepare` at every install. */
const ENABLE_HOOKS = `git config core.hooksPath ${HOOKS_FOLDER}`;

/**
 * `prepare` pointing git at the hooks folder, after what the project's own `prepare` already does;
 * husky, which did it before, leaves it.
 */
export const getPrepareScript = (current: string | undefined): string => {
  const kept = (current ?? "")
    .split("&&")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== "husky");
  return kept.includes(ENABLE_HOOKS) ? kept.join(" && ") : [...kept, ENABLE_HOOKS].join(" && ");
};
