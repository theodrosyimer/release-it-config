// A file of a scratch tree, written with the folders it needs (the functions' fixtures)
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const writeFixtureFile = (path: string, text: string): void => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}
