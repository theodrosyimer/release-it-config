/**
 * The project's own oxfmt, the one `oxc-config project setup` installs (`node_modules/.bin/oxfmt`): it
 * prints a text from standard input as the file at its path, with the project's configuration
 * (`oxfmt.config.ts` or `.oxfmtrc.json`, the preset's `objectWrap` and `sortPackageJson`
 * included). A project without it, and a file oxfmt has no parser for (`.nvmrc`), keep the text
 * the setup printed.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import type { FormatterPort } from '#/release/domain/formatter.port'

export class OxfmtFormatter implements FormatterPort {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  format(path: string, text: string): string {
    const oxfmt = join(this.root, 'node_modules/.bin/oxfmt')

    if (!existsSync(oxfmt)) return text
    const { status, stdout } = spawnSync(oxfmt, [`--stdin-filepath=${path}`], {
      cwd: this.root,
      input: text,
      encoding: 'utf8',
    })

    return status === 0 ? stdout : text
  }
}
