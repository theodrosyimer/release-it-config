/** The project's git repository, read with the git command line from the project's root. */
import { spawnSync } from "node:child_process";

import type { RepositoryPort } from "#/release/slices/set-up-project/repository.port";

export class GitCliRepository implements RepositoryPort {
  readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  findLatestTag(): string | undefined {
    const { status, stdout } = spawnSync("git", ["describe", "--tags", "--match=*", "--abbrev=0"], {
      cwd: this.root,
      encoding: "utf8",
    });
    const tag = stdout.trim();
    return status === 0 && tag.length > 0 ? tag : undefined;
  }
}
