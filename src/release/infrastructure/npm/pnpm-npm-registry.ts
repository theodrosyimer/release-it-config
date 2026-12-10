/**
 * npm through pnpm and npm's own command line, from the project's root. Publishing and adding a
 * trusted publisher inherit the terminal, so npm's two-factor prompt reaches the owner.
 */
import { spawnSync } from "node:child_process";

import type { NpmRegistryPort } from "#/release/slices/set-up-project/npm-registry.port";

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
    if (/E404|404 Not Found|Not Found - 404/.test(stderr)) return false;
    throw new Error(`pnpm view ${name} failed: ${stderr.trim()}`);
  }

  build(): boolean {
    return this.runInTerminal("pnpm", ["build"]);
  }

  publish(): boolean {
    return this.runInTerminal("pnpm", ["publish", "--access", "public"]);
  }

  trust(name: string, repository: string, workflowFile: string): boolean {
    // npm 12's `trust`: the Mac's npm 10 has none (docs/npm-first-publish-and-trusted-publisher.md).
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
    ]);
  }

  runInTerminal(command: string, words: string[]): boolean {
    return spawnSync(command, words, { cwd: this.root, stdio: "inherit" }).status === 0;
  }
}
