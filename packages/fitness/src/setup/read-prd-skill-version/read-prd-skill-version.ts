/**
 * The version of the prd skill a machine holds (prd.json fitness/setup/copy), which spec validity
 * runs in place: a skill that changes brings new conventions as a new fitness does.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { parse } from 'yaml'
import { z } from 'zod'

const SKILL_FILE = '.claude/skills/dev__prd/SKILL.md'

const frontMatterSchema = z.object({ metadata: z.object({ version: z.string() }) })

/**
 * The skill's version, its metadata.version; none on a machine without the skill.
 *
 * @param home - The home folder of the machine's user.
 */
export const readPrdSkillVersion = (home: string): string | undefined => {
  const file = join(home, SKILL_FILE)

  if (!existsSync(file)) return undefined
  const [, frontMatter = ''] = readFileSync(file, 'utf8').split(/^---$/m)

  return frontMatterSchema.safeParse(parse(frontMatter)).data?.metadata.version
}
