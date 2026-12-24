/** The project on the disk: every path from its root, the folder the setup runs in. */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { ProjectPort } from '#/release/domain/project.port'

export class NodeProject implements ProjectPort {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  readText(path: string): string | undefined {
    const file = join(this.root, path)

    return existsSync(file) ? readFileSync(file, 'utf8') : undefined
  }

  writeText(path: string, text: string): void {
    const file = join(this.root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }

  remove(path: string): void {
    rmSync(join(this.root, path))
  }

  listFiles(folder: string): Array<string> {
    const path = join(this.root, folder)

    if (!existsSync(path)) return []

    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort()
  }

  listNames(folder: string): Array<string> {
    const path = join(this.root, folder)

    if (!existsSync(path)) return []

    return readdirSync(path).sort()
  }
}
