/** The project's git repository, read with the git command line from the project's root. */
import { spawnSync } from 'node:child_process'

import type { RepositoryPort } from '#/release/domain/repository.port'
import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'

const GITHUB_REMOTE_PATTERN = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/

export class GitCliRepository implements RepositoryPort {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  /** What git prints, trimmed; none when it fails. */
  read(words: Array<string>): string | undefined {
    const { status, stdout } = spawnSync('git', words, {
      cwd: this.root,
      encoding: 'utf8',
      env: stripRepositoryVariables(process.env),
    })

    return status === 0 ? stdout.trim() : undefined
  }

  findLatestTag(): string | undefined {
    const tag = this.read(['describe', '--tags', '--match=*', '--abbrev=0'])

    return tag === undefined || tag.length === 0 ? undefined : tag
  }

  isCleanAt(tag: string): boolean {
    const tagsAtHead = this.read(['tag', '--points-at', 'HEAD'])?.split('\n') ?? []

    return tagsAtHead.includes(tag) && this.read(['status', '--porcelain']) === ''
  }

  findHooksPath(): string | undefined {
    const path = this.read(['config', '--get', 'core.hooksPath'])

    return path === undefined || path.length === 0 ? undefined : path
  }

  findGitHubRepository(): string | undefined {
    const url = this.read(['remote', 'get-url', 'origin'])

    return url === undefined ? undefined : GITHUB_REMOTE_PATTERN.exec(url)?.[1]
  }
}
