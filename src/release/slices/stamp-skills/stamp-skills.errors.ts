/** What `release-it-config skill stamp` refuses, writing nothing: the release stops there. */
export class SkillFrontMatterMissingError {
  readonly _tag = 'SkillFrontMatterMissingError'
  readonly code = 'front-matter-missing'
  readonly problem: string
  readonly fix =
    'write its front matter between two --- lines at the top of the file, then release again'

  constructor(path: string) {
    this.problem = `${path} has no front matter, where an agent reads a skill's name and description`
  }
}

export type StampSkillsError = SkillFrontMatterMissingError
