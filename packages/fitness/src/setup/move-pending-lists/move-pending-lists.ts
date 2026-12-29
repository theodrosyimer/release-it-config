/**
 * The pending lists an earlier setup wrote in `fitness/pending/`, moved to `.fitness/pending/`, where
 * the functions read them (prd.json fitness/setup/pending-lists): a project never holds both folders.
 */
import { cpSync, existsSync, readdirSync, rmSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Moves them; a list `.fitness/` holds already is kept as it is. The folder they leave is removed once
 * it holds nothing else, since a project may keep files of its own in it.
 */
export const movePendingLists = (root: string): void => {
  const former = join(root, 'fitness')
  const lists = join(former, 'pending')

  if (!existsSync(lists)) return
  cpSync(lists, join(root, '.fitness/pending'), { recursive: true, force: false })
  rmSync(lists, { recursive: true })

  if (readdirSync(former).length === 0) rmdirSync(former)
}
