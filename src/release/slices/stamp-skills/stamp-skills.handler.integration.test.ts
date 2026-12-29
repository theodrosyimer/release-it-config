/**
 * `release-it-config skill stamp`'s scenarios (src/release/prd.json), each in a scratch project on
 * the real disk: its Given written as files, its When run through the handler.
 */
import { afterEach, describe, expect, it } from 'vitest'

import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import {
  type ScratchProject,
  createPackageJsonFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { StampSkillsHandler } from '#/release/slices/stamp-skills/stamp-skills.handler'

const SLICE = 'release-it-config/release/stamp-skills'

const SKILL_PATH = 'skills/tool/SKILL.md'

/** A skill as oxfmt writes one: a folded description, the metadata given, a body with its own ---. */
const createSkillFixture = (metadata: string): string =>
  `---\nname: tool\ndescription: >-\n  Runs the tool: each word\n  on its own line.\n${metadata}---\n\n# Tool\n\n---\n\nversion: '1.2.0'\n`

const scratches: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove()
})

const createPackage = (files: Record<string, string>): ScratchProject => {
  const scratch = createScratchProjectFixture({
    'package.json': createPackageJsonFixture({ version: '1.3.0' }),
    ...files,
  })
  scratches.push(scratch)

  return scratch
}

const stamp = (scratch: ScratchProject) =>
  new StampSkillsHandler(scratch.project, new PnpmWorkspace(scratch.root)).execute({
    version: '1.3.0',
  })

describe(SLICE, () => {
  describe('Scenario: The release of a package that ships skills', () => {
    it("gives each skill the release's version and keeps every other byte", () => {
      const scratch = createPackage({
        [SKILL_PATH]: createSkillFixture("metadata:\n  version: '1.2.0'\n"),
        'skills/tool-setup/SKILL.md': createSkillFixture('metadata:\n  version: "1.2.0" # kept\n'),
      })

      const answer = stamp(scratch)

      expect({
        answer,
        tool: scratch.project.readText(SKILL_PATH),
        setup: scratch.project.readText('skills/tool-setup/SKILL.md'),
      }).toEqual({
        answer: { _tag: 'Stamped', written: [SKILL_PATH, 'skills/tool-setup/SKILL.md'] },
        tool: createSkillFixture("metadata:\n  version: '1.3.0'\n"),
        setup: createSkillFixture("metadata:\n  version: '1.3.0' # kept\n"),
      })
    })
  })

  describe('Scenario: A skill that carries no version', () => {
    it('ends its front matter with the version', () => {
      const scratch = createPackage({ [SKILL_PATH]: createSkillFixture('') })

      stamp(scratch)

      expect(scratch.project.readText(SKILL_PATH)).toBe(
        createSkillFixture("metadata:\n  version: '1.3.0'\n"),
      )
    })
  })

  describe('Scenario: A skill whose metadata holds no version', () => {
    it('adds the version to its metadata', () => {
      const scratch = createPackage({
        [SKILL_PATH]: createSkillFixture('metadata:\n    author: Acme\n'),
      })

      stamp(scratch)

      expect(scratch.project.readText(SKILL_PATH)).toBe(
        createSkillFixture("metadata:\n    version: '1.3.0'\n    author: Acme\n"),
      )
    })
  })

  describe('Scenario: A package that ships no skill', () => {
    it('writes nothing', () => {
      expect(stamp(createPackage({}))).toEqual({ _tag: 'Stamped', written: [] })
    })
  })

  describe("Scenario: Skills already at the release's version", () => {
    it('writes nothing', () => {
      const scratch = createPackage({
        [SKILL_PATH]: createSkillFixture("metadata:\n  version: '1.3.0'\n"),
      })

      expect(stamp(scratch)).toEqual({ _tag: 'Stamped', written: [] })
    })
  })

  describe('Scenario: A folder of skills that is no skill', () => {
    it('leaves it alone and stamps the skill beside it', () => {
      const scratch = createPackage({
        'skills/shared/words.md': '# Words\n',
        [SKILL_PATH]: createSkillFixture("metadata:\n  version: '1.2.0'\n"),
      })

      expect({
        answer: stamp(scratch),
        shared: scratch.project.readText('skills/shared/SKILL.md'),
      }).toEqual({ answer: { _tag: 'Stamped', written: [SKILL_PATH] }, shared: undefined })
    })
  })

  describe('Scenario: The release of a monorepo whose packages ship skills', () => {
    it("gives each package's skill the release's version, a private package's too, and names each from the root", () => {
      const checks = 'packages/checks/skills/checks/SKILL.md'
      const tool = 'packages/tool/skills/tool/SKILL.md'
      const before = createSkillFixture("metadata:\n  version: '1.2.0'\n")
      const scratch = createPackage({
        'pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
        'packages/checks/package.json': createPackageJsonFixture({
          name: '@acme/checks',
          private: true,
        }),
        [checks]: before,
        'packages/tool/package.json': createPackageJsonFixture(),
        [tool]: before,
      })

      const answer = stamp(scratch)

      const after = createSkillFixture("metadata:\n  version: '1.3.0'\n")
      expect({
        answer,
        checks: scratch.project.readText(checks),
        tool: scratch.project.readText(tool),
      }).toEqual({
        answer: { _tag: 'Stamped', written: [checks, tool] },
        checks: after,
        tool: after,
      })
    })
  })

  describe('Scenario: A SKILL.md with no front matter', () => {
    it('refuses, naming it, and writes no skill', () => {
      const first = createSkillFixture("metadata:\n  version: '1.2.0'\n")
      const scratch = createPackage({ 'skills/a-tool/SKILL.md': first, [SKILL_PATH]: '# Tool\n' })

      expect({
        answer: stamp(scratch),
        first: scratch.project.readText('skills/a-tool/SKILL.md'),
      }).toMatchObject({
        answer: {
          _tag: 'Refused',
          error: {
            _tag: 'SkillFrontMatterMissingError',
            problem: expect.stringContaining(`${SKILL_PATH} has no front matter`),
          },
        },
        first,
      })
    })
  })
})
