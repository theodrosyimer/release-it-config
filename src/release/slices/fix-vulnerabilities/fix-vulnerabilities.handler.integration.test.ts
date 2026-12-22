/**
 * The scenarios of the daily vulnerability fix (src/release/prd.json), each in a scratch project on
 * the real disk: what pnpm's audit and the CI answer is given, and `main` is what the CI's fake kept.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import type { DependencyAudit } from '#/release/domain/dependency-audit.port'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { CiRunnerFake } from '#/release/infrastructure/github/ci-runner.fake'
import { DependencyAuditFake } from '#/release/infrastructure/pnpm/dependency-audit.fake'
import {
  type ScratchProject,
  createPackageJsonFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { AuditUnreadableError } from '#/release/slices/fix-vulnerabilities/fix-vulnerabilities.errors'
import { FixVulnerabilitiesHandler } from '#/release/slices/fix-vulnerabilities/fix-vulnerabilities.handler'

const WORKSPACE = 'pnpm-workspace.yaml'
const LIST = '.github/vulnerability-overrides.json'

const QS = { 'qs@<6.16.1': '^6.16.1' }
const MINIMATCH = { 'minimatch@>=7.0.0 <11.0.1': '^11.0.1' }
const TAR = { 'tar@<8.0.2': '^8.0.2' }

const scratches: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove()
})

const createFix = (audited: Partial<DependencyAudit>, files: Record<string, string> = {}) => {
  const scratch = createScratchProjectFixture({
    'package.json': createPackageJsonFixture(),
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    [WORKSPACE]: 'minimumReleaseAge: 4320\n',
    ...files,
  })
  scratches.push(scratch)
  const audit = new DependencyAuditFake()
  audit.auditToReturn = {
    overrides: {},
    releaseAgeExclusions: [],
    direct: [],
    shipped: [],
    ...audited,
  }
  const ciRunner = new CiRunnerFake(scratch.project)
  const handler = new FixVulnerabilitiesHandler(
    scratch.project,
    audit,
    ciRunner,
    new OxfmtFormatter(scratch.root),
  )

  return { scratch, audit, ciRunner, handler }
}

/** The settings and the list of the commit `main` was moved to. */
const readMain = ({ landed }: CiRunnerFake) => ({
  workspace: parse(landed?.[WORKSPACE] ?? 'null'),
  list: JSON.parse(landed?.[LIST] ?? 'null'),
})

describe('release-it-config/release/fix-vulnerabilities', () => {
  describe('Scenario: The fixes pass the CI', () => {
    it("moves main to qs's override, with the lock file and the override listed", () => {
      const { ciRunner, handler } = createFix({
        overrides: QS,
        releaseAgeExclusions: ['qs@6.16.1'],
      })

      const answer = handler.execute()

      expect({
        answer,
        files: Object.keys(ciRunner.landed ?? {}),
        ...readMain(ciRunner),
      }).toStrictEqual({
        answer: { _tag: 'Landed', fixed: ['qs'], removed: [], failed: [] },
        files: [WORKSPACE, 'pnpm-lock.yaml', LIST],
        workspace: {
          minimumReleaseAge: 4320,
          overrides: QS,
          minimumReleaseAgeExclude: ['qs@6.16.1'],
        },
        list: { overrides: ['qs@<6.16.1'], minimumReleaseAgeExclude: ['qs@6.16.1'] },
      })
    })
  })

  describe('Scenario: The fixes pass the CI', () => {
    it("prints both files as the project's formatter does, which the CI checks", () => {
      const { scratch, audit, ciRunner } = createFix({ overrides: QS })
      const formatter = { format: (path: string) => `# ${path}, formatted\n` }

      new FixVulnerabilitiesHandler(scratch.project, audit, ciRunner, formatter).execute()

      expect([ciRunner.landed?.[WORKSPACE], ciRunner.landed?.[LIST]]).toStrictEqual([
        `# ${WORKSPACE}, formatted\n`,
        `# ${LIST}, formatted\n`,
      ])
    })
  })

  describe('Scenario: No fix passes the CI', () => {
    it('leaves main and the files as they were, and names each package', () => {
      const { scratch, ciRunner, handler } = createFix({ overrides: { ...QS, ...MINIMATCH } })
      ciRunner.verdictsToReturn = [false, false, false]

      const answer = handler.execute()

      expect({
        answer,
        main: ciRunner.landed,
        workspace: scratch.project.readText(WORKSPACE),
        runs: ciRunner.commits.length,
      }).toStrictEqual({
        answer: { _tag: 'NonePassed', fixed: [], removed: [], failed: ['qs', 'minimatch'] },
        main: undefined,
        workspace: 'minimumReleaseAge: 4320\n',
        runs: 3,
      })
    })
  })

  describe('Scenario: One fix breaks the CI', () => {
    it('moves main to the two the CI passed together, and names the other', () => {
      const { scratch, audit, ciRunner, handler } = createFix({
        overrides: { ...QS, ...MINIMATCH, ...TAR },
      })
      ciRunner.verdictsToReturn = [false, true, false, true]
      const lockFile = scratch.project.readText('pnpm-lock.yaml') ?? ''

      audit.resolve = () => {
        const text = scratch.project.readText('pnpm-lock.yaml') ?? ''
        scratch.project.writeText('pnpm-lock.yaml', `${text}resolved: once\n`)

        return true
      }

      const answer = handler.execute()

      expect({
        answer,
        overrides: readMain(ciRunner).workspace?.overrides,
        list: readMain(ciRunner).list?.overrides,
        lockFile: ciRunner.landed?.['pnpm-lock.yaml'],
      }).toStrictEqual({
        answer: { _tag: 'Landed', fixed: ['qs', 'tar'], removed: [], failed: ['minimatch'] },
        overrides: { ...QS, ...TAR },
        list: ['qs@<6.16.1', 'tar@<8.0.2'],
        // Resolved from main's own, never from the one a failed try left
        lockFile: `${lockFile}resolved: once\n`,
      })
    })
  })

  describe('Scenario: An override is no longer needed', () => {
    it("removes it and keeps the one still needed as main holds it, Renovate's pin included", () => {
      const { ciRunner, handler } = createFix(
        { overrides: TAR },
        {
          [WORKSPACE]:
            'minimumReleaseAge: 4320\nminimumReleaseAgeExclude:\n  - qs@6.16.1\noverrides:\n  qs@<6.16.1: ^6.16.1\n  tar@<8.0.2: 8.0.3\n',
          [LIST]: JSON.stringify({
            overrides: ['qs@<6.16.1', 'tar@<8.0.2'],
            minimumReleaseAgeExclude: ['qs@6.16.1'],
          }),
        },
      )

      const answer = handler.execute()

      expect({ answer, ...readMain(ciRunner) }).toStrictEqual({
        answer: { _tag: 'Landed', fixed: [], removed: ['qs@<6.16.1', 'qs@6.16.1'], failed: [] },
        workspace: { minimumReleaseAge: 4320, overrides: { 'tar@<8.0.2': '8.0.3' } },
        list: { overrides: ['tar@<8.0.2'], minimumReleaseAgeExclude: [] },
      })
    })
  })

  describe('Scenario: An override is no longer needed', () => {
    it('keeps the release age exclusion the lock file still needs', () => {
      const { audit, ciRunner, handler } = createFix(
        {},
        {
          [WORKSPACE]:
            'minimumReleaseAge: 4320\nminimumReleaseAgeExclude:\n  - qs@6.16.1\noverrides:\n  qs@<6.16.1: ^6.16.1\n',
          [LIST]: JSON.stringify({
            overrides: ['qs@<6.16.1'],
            minimumReleaseAgeExclude: ['qs@6.16.1'],
          }),
        },
      )
      audit.resolutionsToReturn = [false]

      handler.execute()

      expect(readMain(ciRunner)).toStrictEqual({
        workspace: { minimumReleaseAge: 4320, minimumReleaseAgeExclude: ['qs@6.16.1'] },
        list: { overrides: [], minimumReleaseAgeExclude: ['qs@6.16.1'] },
      })
    })
  })

  describe('Scenario: The owner wrote an override', () => {
    it("leaves it and its comment as they were, beside qs's", () => {
      const own = "overrides:\n  # archunit needs TypeScript 6\n  'archunit>typescript': 6.0.3\n"
      const { ciRunner, handler } = createFix(
        { overrides: QS },
        {
          [WORKSPACE]: `${own}  tar@<8.0.2: ^8.0.2\n`,
          [LIST]: JSON.stringify({ overrides: ['tar@<8.0.2'], minimumReleaseAgeExclude: [] }),
        },
      )

      handler.execute()

      expect(ciRunner.landed?.[WORKSPACE]).toBe(`${own}  qs@<6.16.1: ^6.16.1\n`)
    })
  })

  describe('Scenario: Nothing is vulnerable', () => {
    it('changes no file and starts no CI run', () => {
      const { scratch, ciRunner, handler } = createFix({})

      const answer = handler.execute()

      expect({
        answer,
        runs: ciRunner.commits.length,
        workspace: scratch.project.readText(WORKSPACE),
        list: scratch.project.readText(LIST),
      }).toStrictEqual({
        answer: { _tag: 'NothingToFix' },
        runs: 0,
        workspace: 'minimumReleaseAge: 4320\n',
        list: undefined,
      })
    })
  })

  describe('Scenario: A direct dependency is vulnerable', () => {
    it('leaves it to Renovate, qs overridden', () => {
      const { ciRunner, handler } = createFix({
        overrides: { 'minimist@<1.2.6': '^1.2.6', ...QS },
        releaseAgeExclusions: ['minimist@1.2.6'],
        direct: ['minimist'],
      })

      handler.execute()

      expect(readMain(ciRunner).workspace).toStrictEqual({ minimumReleaseAge: 4320, overrides: QS })
    })
  })

  describe('Scenario: A vulnerable package is shipped to users', () => {
    it('overrides qs alone, which no user installs', () => {
      const { ciRunner, handler } = createFix({
        overrides: { 'zod@<4.6.6': '^4.6.6', ...QS },
        shipped: ['zod'],
      })

      handler.execute()

      expect(readMain(ciRunner).workspace).toStrictEqual({ minimumReleaseAge: 4320, overrides: QS })
    })
  })

  describe('Scenario: main moved while the CI ran', () => {
    it('moves nothing, and says so', () => {
      const { ciRunner, handler } = createFix({ overrides: QS })
      ciRunner.landToReturn = false

      const answer = handler.execute()

      expect({ answer, main: ciRunner.landed }).toStrictEqual({
        answer: { _tag: 'MainMoved' },
        main: undefined,
      })
    })
  })

  describe("Scenario: The vulnerability check can't be read", () => {
    it('refuses, no file changed and no CI run started', () => {
      const { scratch, audit, ciRunner, handler } = createFix({})
      audit.auditToReturn = undefined

      const answer = handler.execute()

      expect({
        answer,
        runs: ciRunner.commits.length,
        workspace: scratch.project.readText(WORKSPACE),
      }).toStrictEqual({
        answer: { _tag: 'Refused', error: new AuditUnreadableError() },
        runs: 0,
        workspace: 'minimumReleaseAge: 4320\n',
      })
    })
  })
})
