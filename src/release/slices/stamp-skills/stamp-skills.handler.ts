/**
 * `release-it-config skill stamp <version>`, which the shared configuration runs once release-it
 * has bumped package.json: each `skills/<name>/SKILL.md` the package ships, or a package of the
 * monorepo, carries the release's version as its `metadata.version`, in the release commit.
 */
import type { Executable } from '#/core/executable'
import { SKILLS_FOLDER_PATH } from '#/release/contracts/project-layout'
import type { ProjectPort } from '#/release/domain/project.port'
import type { WorkspacePort } from '#/release/domain/workspace.port'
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
  readonly workspace: WorkspacePort

  constructor(project: ProjectPort, workspace: WorkspacePort) {
    this.project = project
    this.workspace = workspace
  }

  execute({ version }: StampSkillsInput): StampSkillsAnswer {
    const skills = this.listSkillPaths().flatMap((path) => {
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

  /** Where the project's skills may be: the root's own, then each package's of a monorepo. */
  listSkillPaths(): Array<string> {
    const packages = this.workspace.listPackages().filter(({ path }) => path !== '.')

    return [
      SKILLS_FOLDER_PATH,
      ...packages.map(({ path }) => `${path}/${SKILLS_FOLDER_PATH}`),
    ].flatMap((folder) =>
      this.project.listNames(folder).map((name) => `${folder}/${name}/SKILL.md`),
    )
  }
}
