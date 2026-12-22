/** What `release-it-config skill stamp` refuses, writing nothing: the release stops there. */
export class SkillFrontMatterMissingError {
  readonly _tag = 'SkillFrontMatterMissingError'
  readonly message: string

  constructor(path: string) {
    this.message = `${path} has no front matter: an agent reads a skill's name and description there; write it between two --- lines at the top of the file, then release again`
  }
}

export type StampSkillsError = SkillFrontMatterMissingError
