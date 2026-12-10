/**
 * npm through pnpm and npm's own command line, from the project's root. Signing in, publishing and
 * adding a trusted publisher inherit the terminal, so npm's prompts reach the owner.
 *
 * `pnpm login` keeps the sign-in in pnpm's own `auth.ini`, never `~/.npmrc`, so npm 12 answers 401
 * until it is pointed there (docs/npm-first-publish-and-trusted-publisher.md; measured again on
 * 2026-12-10: `npx npm@latest whoami` 401, the same with `--userconfig <auth.ini>` the account).
 * The flag follows `npm@latest`, so it reaches that npm alone and `npx` keeps `~/.npmrc`. It is
 * one word, `--userconfig=<file>`: `npm trust` reads `--userconfig <file>` as a flag and a stray
 * positional argument, `EUSAGE` (npm 12.2.3, 2026-12-10: the owner's first publish of 0.2.0, then
 * both forms with `--dry-run`, the one-word form accepted).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { NpmRegistryPort } from "#/release/domain/npm-registry.port";

/** Where pnpm keeps its sign-in: macOS's preferences, else the XDG configuration folder. */
const getPnpmAuthFiles = (): string[] => [
  join(homedir(), "Library", "Preferences", "pnpm", "auth.ini"),
  join(process.env["XDG_CONFIG_HOME"] ?? join(homedir(), ".config"), "pnpm", "auth.ini"),
];

export class PnpmNpmRegistry implements NpmRegistryPort {
  readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  isPublished(name: string): boolean {
    const { status, stderr } = spawnSync("pnpm", ["view", name, "name"], {
      cwd: this.root,
      encoding: "utf8",
    });
    if (status === 0) return true;
    // pnpm 12.11.2, for a package npm does not hold: "ERR_PNPM_FETCH_404 … Not Found - 404", exit 1.
    if (/ERR_PNPM_FETCH_404|Not Found - 404/.test(stderr)) return false;
    throw new Error(`pnpm view ${name} failed: ${stderr.trim()}`);
  }

  signIn(): boolean {
    const signedIn = spawnSync("pnpm", ["whoami"], { cwd: this.root, stdio: "ignore" });
    return signedIn.status === 0 || this.runInTerminal("pnpm", ["login"]);
  }

  build(): boolean {
    return this.runInTerminal("pnpm", ["build"]);
  }

  publish(): boolean {
    return this.runInTerminal("pnpm", ["publish", "--access", "public"]);
  }

  trust(name: string, repository: string, workflowFile: string): boolean {
    const authFile = getPnpmAuthFiles().find((file) => existsSync(file));
    return this.runInTerminal("npx", [
      "--yes",
      "npm@latest",
      "trust",
      "github",
      name,
      "--file",
      workflowFile,
      "--repository",
      repository,
      "--allow-publish",
      ...(authFile === undefined ? [] : [`--userconfig=${authFile}`]),
    ]);
  }

  runInTerminal(command: string, words: string[]): boolean {
    return spawnSync(command, words, { cwd: this.root, stdio: "inherit" }).status === 0;
  }
}
