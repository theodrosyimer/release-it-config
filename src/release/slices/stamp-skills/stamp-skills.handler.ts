/**
 * `release-it-config skill stamp <version>`, which the shared configuration runs once release-it
 * has bumped package.json: each `skills/<name>/SKILL.md` the package ships carries the release's
 * version as its `metadata.version`, in the release commit.
 */
import type { Executable } from '#/core/executable'
import { SKILLS_FOLDER_PATH } from '#/release/contracts/project-layout'
import type { ProjectPort } from '#/release/domain/project.port'
import { stampSkill } from '#/release/slices/stamp-skills/stamp-skill'
import {
  SkillFrontMatterMissingError,
  type StampSkillsError,
} from '#/release/slices/stamp-skills/stamp-skills.errors'

export type StampSkillsInput = { version: string }

export type StampSkillsAnswer =
  | { _tag: 'Stamped'; written: Array<string> }
  | { _tag: 'Refused'; error: StampSkillsError }

export class StampSkillsHandler implements Executable<StampSkillsInput, StampSkillsAnswer> {
  readonly project: ProjectPort

  constructor(project: ProjectPort) {
    this.project = project
  }

  execute({ version }: StampSkillsInput): StampSkillsAnswer {
    const skills = this.project.listNames(SKILLS_FOLDER_PATH).flatMap((name) => {
      const path = `${SKILLS_FOLDER_PATH}/${name}/SKILL.md`
      const text = this.project.readText(path)

      return text === undefined ? [] : [{ path, text, stamped: stampSkill(text, version) }]
    })
    const refused = skills.find(({ stamped }) => stamped === undefined)

    // Refused before any file is written, so a stopped release leaves no skill half stamped
    if (refused !== undefined)
      return { _tag: 'Refused', error: new SkillFrontMatterMissingError(refused.path) }
    const written = skills.flatMap(({ path, text, stamped }) => {
      if (stamped === undefined || stamped === text) return []
      this.project.writeText(path, stamped)

      return [path]
    })

    return { _tag: 'Stamped', written }
  }
}
