/**
 * The command line as a set-up project runs it, in a scratch project: the exit code it answers with, and
 * what it prints and where.
 */
import { spawnSync } from 'node:child_process'
import { chmodSync } from 'node:fs'
import { delimiter, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createCommandLineWordsFixture } from '#/cli.fixture'
import { COMMAND_LINE } from '#/release/contracts/command-line'
import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'
import {
  type ScratchProject,
  createPackageJsonFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'

/** What Node runs: the command line's source, or, on the compiled output, the file the build wrote. */
const CLI = createCommandLineWordsFixture()

const SCRATCHES: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of SCRATCHES.splice(0)) scratch.remove()
})

const createScratch = (files: Record<string, string>): ScratchProject => {
  const scratch = createScratchProjectFixture(files)
  SCRATCHES.push(scratch)

  return scratch
}

const run = (scratch: ScratchProject, words: Array<string>) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [...CLI, ...words], {
    cwd: scratch.root,
    encoding: 'utf8',
  })

  return { status, stdout, stderr }
}

describe('the command line', () => {
  it('skill stamp prints each skill it stamped, says when there is none, and exits with 1 on a refusal', () => {
    const skill = createScratch({ 'skills/tool/SKILL.md': '---\nname: tool\n---\n' })
    const refused = createScratch({ 'skills/tool/SKILL.md': '# Tool\n' })

    expect([
      run(skill, ['skill', 'stamp', '1.3.0', '--text']),
      run(createScratch({}), ['skill', 'stamp', '1.3.0', '--text']),
      run(refused, ['skill', 'stamp', '1.3.0', '--text']),
    ]).toEqual([
      { status: 0, stdout: 'stamped skills/tool/SKILL.md with 1.3.0\n', stderr: '' },
      { status: 0, stdout: 'stamped nothing: every skill is at 1.3.0\n', stderr: '' },
      {
        status: 1,
        stdout: expect.stringMatching(
          /^front-matter-missing: skills\/tool\/SKILL\.md has no front matter/,
        ),
        stderr: '',
      },
    ])
  })

  it.each([
    ['NonePassed', 'failure', 1, 'failed: qs\n'],
    ['Landed', 'success', 0, 'fixed: qs\n'],
  ] as const)(
    'vulnerability fix prints %s when the CI run ends in %s, and exits with %i',
    (outcome, conclusion, status, line) => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
        'pnpm-workspace.yaml': 'minimumReleaseAge: 4320\n',
        // What `pnpm audit` and `gh` answer, one vulnerable package and one CI run over
        'bin/pnpm': `#!/bin/sh
case "$*" in
  *--fix*) printf 'overrides:\\n  qs@<6.16.1: ^6.16.1\\n' >> pnpm-workspace.yaml ;;
  *) echo '{ "advisories": {} }' ;;
esac
`,
        'bin/gh': `#!/bin/sh
[ "$1" = run ] && echo '[{ "status": "completed", "conclusion": "${conclusion}" }]'
exit 0
`,
      })
      chmodSync(join(scratch.root, 'bin/pnpm'), 0o755)
      chmodSync(join(scratch.root, 'bin/gh'), 0o755)
      scratch.tag('v1.2.0')
      const origin = createScratch({})
      const environment = {
        ...stripRepositoryVariables(process.env),
        PATH: [join(scratch.root, 'bin'), process.env['PATH']].join(delimiter),
        GIT_AUTHOR_NAME: 'scratch',
        GIT_AUTHOR_EMAIL: 'scratch@example.invalid',
        GIT_COMMITTER_NAME: 'scratch',
        GIT_COMMITTER_EMAIL: 'scratch@example.invalid',
      }
      const options = { cwd: scratch.root, encoding: 'utf8', env: environment } as const
      spawnSync('git', ['init', '--quiet', '--bare', origin.root], options)
      scratch.setOrigin(origin.root)
      // In the repository, never in the environment: the command drops git's variables, and its
      // commit would then wait for the owner's signing key
      spawnSync('git', ['config', 'commit.gpgsign', 'false'], options)
      spawnSync('git', ['push', '--quiet', 'origin', 'main'], options)

      const fix = spawnSync(process.execPath, [...CLI, 'vulnerability', 'fix', '--text'], options)

      expect({ status: fix.status, stdout: fix.stdout }, fix.stderr).toEqual({
        status,
        stdout: `${COMMAND_LINE.vulnerabilityOutcomes[outcome]}\n${line}`,
      })
    },
  )
})
