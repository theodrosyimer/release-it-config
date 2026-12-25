/**
 * `release-it-config package publish`'s scenarios (src/release/prd.json), each in a scratch project on the
 * real disk and with real git, npm faked: its Given written as files, its When run through the
 * handler.
 */
import { afterEach, describe, expect, it } from 'vitest'

import { GitCliRepository } from '#/release/infrastructure/git/git-cli-repository'
import { NpmRegistryFake } from '#/release/infrastructure/npm/npm-registry.fake'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import {
  type ScratchProject,
  createMonorepoFilesFixture,
  createPackageJsonFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { PublishToNpmHandler } from '#/release/slices/publish-to-npm/publish-to-npm.handler'

const SLICE = 'release-it-config/release/publish-to-npm'

const scratches: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove()
})

/** A package at its release, tagged v1.2.0, its origin acme/tool on GitHub. */
const createReleasedPackage = (fields: Record<string, unknown> = {}): ScratchProject => {
  const scratch = createScratchProjectFixture({ 'package.json': createPackageJsonFixture(fields) })
  scratches.push(scratch)
  scratch.tag('v1.2.0')
  scratch.setOrigin('git@github.com:acme/tool.git')

  return scratch
}

/** Main moved past the release: one more commit on it, then the release's tag checked out, on no branch. */
const movePastRelease = (scratch: ScratchProject): void => {
  scratch.project.writeText('README.md', 'after the release\n')
  scratch.commit('docs: after the release')
  scratch.checkOut('v1.2.0')
}

const publish = (scratch: ScratchProject, npmRegistry: NpmRegistryFake, interactive = true) =>
  new PublishToNpmHandler(
    scratch.project,
    new GitCliRepository(scratch.root),
    npmRegistry,
    new PnpmWorkspace(scratch.root),
  ).execute({ interactive })

describe(SLICE, () => {
  describe("Scenario: The owner publishes a new package's release", () => {
    it('signs in, builds and publishes the release, then adds the trusted publisher, writing no file', () => {
      const scratch = createReleasedPackage({ scripts: { build: 'tsc' } })
      const packageJson = scratch.project.readText('package.json')
      const npmRegistry = new NpmRegistryFake()

      const answer = publish(scratch, npmRegistry)

      expect(answer).toEqual({
        _tag: 'Done',
        npm: {
          _tag: 'Trusted',
          packages: ['@acme/tool'],
          repository: 'acme/tool',
          published: '1.2.0',
          removedPlaceholders: [],
          notListedYet: [],
        },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'signIn',
        'build',
        'publish',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
      expect(scratch.project.readText('package.json')).toBe(packageJson)
    })
  })

  describe('Scenario: The owner publishes a package npm already holds', () => {
    it('adds the trusted publisher alone', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', published: undefined },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'holdsVersion @acme/tool@1.2.0',
        'signIn',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
    })
  })

  describe('Scenario: npm holds the package and not its latest release', () => {
    it('builds and publishes the release, then adds the trusted publisher', () => {
      const scratch = createReleasedPackage({ scripts: { build: 'tsc' } })
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true
      npmRegistry.holdsVersionToReturn = false

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', packages: ['@acme/tool'], published: '1.2.0' },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'holdsVersion @acme/tool@1.2.0',
        'signIn',
        'build',
        'publish',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
    })
  })

  describe('Scenario: npm holds the package and not its latest release, away from it', () => {
    it('publishes nothing and names the tag', () => {
      const scratch = createReleasedPackage()
      scratch.project.writeText('README.md', 'changed\n')
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true
      npmRegistry.holdsVersionToReturn = false

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'NotAtRelease', packages: ['@acme/tool'], tag: 'v1.2.0' },
      })
      expect(npmRegistry.calls).not.toContain('publish')
    })
  })

  describe('Scenario: npm holds a package that has no release', () => {
    it('adds the trusted publisher alone', () => {
      const scratch = createScratchProjectFixture({ 'package.json': createPackageJsonFixture() })
      scratches.push(scratch)
      scratch.setOrigin('git@github.com:acme/tool.git')
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true
      npmRegistry.holdsVersionToReturn = false

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', published: undefined },
      })
    })
  })

  describe("Scenario: The owner publishes a package with npm's stage placeholder", () => {
    it('unpublishes 0.0.0-stage after adding the trusted publisher', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true
      npmRegistry.versionsToReturn = ['0.0.0-stage', '1.2.0']

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', removedPlaceholders: ['@acme/tool'] },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'holdsVersion @acme/tool@1.2.0',
        'signIn',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
        'unpublish @acme/tool@0.0.0-stage',
      ])
    })
  })

  describe("Scenario: The placeholder's removal fails", () => {
    it('names the step that failed, the trusted publisher already added', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true
      npmRegistry.versionsToReturn = ['0.0.0-stage', '1.2.0']
      npmRegistry.unpublishToReturn = false

      expect(publish(scratch, npmRegistry)).toEqual({
        _tag: 'Done',
        npm: { _tag: 'Failed', step: 'remove-placeholder' },
      })
    })
  })

  describe('Scenario: npm does not list the release yet', () => {
    it.each([{ versions: [] }, { versions: ['0.0.0-stage'] }])(
      'keeps the placeholder and names the package to run it again for, npm listing $versions',
      ({ versions }) => {
        const scratch = createReleasedPackage()
        const npmRegistry = new NpmRegistryFake()
        npmRegistry.versionsToReturn = versions

        expect(publish(scratch, npmRegistry)).toMatchObject({
          npm: {
            _tag: 'Trusted',
            published: '1.2.0',
            removedPlaceholders: [],
            notListedYet: ['@acme/tool'],
          },
        })
        expect(npmRegistry.calls).not.toContain('unpublish @acme/tool@0.0.0-stage')
      },
    )
  })

  describe("Scenario: The owner publishes a monorepo's packages", () => {
    it("publishes the workspace once, then adds each package's trusted publisher", () => {
      const scratch = createScratchProjectFixture(createMonorepoFilesFixture())
      scratches.push(scratch)
      scratch.tag('v1.2.0')
      scratch.setOrigin('git@github.com:acme/tool.git')
      const npmRegistry = new NpmRegistryFake()

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', packages: ['@acme/core', '@acme/hours'], published: '1.2.0' },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/core',
        'isPublished @acme/hours',
        'signIn',
        'publishWorkspace',
        'trust @acme/core acme/tool release.yml',
        'listVersions @acme/core',
        'trust @acme/hours acme/tool release.yml',
        'listVersions @acme/hours',
      ])
    })
  })

  describe("Scenario: The owner publishes from the release's tag, main having moved past it", () => {
    it('publishes the release from its tag, then adds the trusted publisher', () => {
      const scratch = createReleasedPackage()
      movePastRelease(scratch)
      const npmRegistry = new NpmRegistryFake()

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', packages: ['@acme/tool'], published: '1.2.0' },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'signIn',
        'publish',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
    })

    it("publishes a monorepo's packages from the tag, then adds each one's trusted publisher", () => {
      const scratch = createScratchProjectFixture(createMonorepoFilesFixture())
      scratches.push(scratch)
      scratch.tag('v1.2.0')
      scratch.setOrigin('git@github.com:acme/tool.git')
      movePastRelease(scratch)
      const npmRegistry = new NpmRegistryFake()

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'Trusted', packages: ['@acme/core', '@acme/hours'], published: '1.2.0' },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/core',
        'isPublished @acme/hours',
        'signIn',
        'publishWorkspace',
        'trust @acme/core acme/tool release.yml',
        'listVersions @acme/core',
        'trust @acme/hours acme/tool release.yml',
        'listVersions @acme/hours',
      ])
    })
  })

  describe('Scenario: The owner publishes away from the release', () => {
    it('publishes nothing from a tree that changed since the tag', () => {
      const scratch = createReleasedPackage()
      scratch.project.writeText('README.md', 'changed\n')
      const npmRegistry = new NpmRegistryFake()

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: 'NotAtRelease', tag: 'v1.2.0' },
      })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool'])
    })
  })

  describe('Scenario: The owner publishes outside a terminal', () => {
    it('asks nothing of npm', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()

      expect(publish(scratch, npmRegistry, false)).toEqual({
        _tag: 'Done',
        npm: { _tag: 'NotInTerminal' },
      })
      expect(npmRegistry.calls).toEqual([])
    })
  })

  describe('Scenario: The owner publishes where there is no package.json', () => {
    it('refuses', () => {
      const scratch = createScratchProjectFixture({})
      scratches.push(scratch)

      expect(publish(scratch, new NpmRegistryFake())).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'NoPackageJsonError' },
      })
    })
  })

  describe('Scenario: The owner publishes a package with no name', () => {
    it('refuses', () => {
      const scratch = createScratchProjectFixture({
        'package.json': `${JSON.stringify({ version: '1.2.0' })}\n`,
      })
      scratches.push(scratch)

      expect(publish(scratch, new NpmRegistryFake())).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'NoPackageNameError' },
      })
    })
  })
})
