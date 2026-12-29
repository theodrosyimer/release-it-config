#!/usr/bin/env node
/**
 * The command line, run at the project's root: the folder it runs in is the project. Its commands and
 * its faults are `COMMAND_LINE` (`release/contracts/command-line.ts`), which the contract records:
 * written once, there. `@thyi/command-line`'s `answerCommandLine` reads its words from that same
 * definition and prints what each command answers: one line of JSON, or lines for a person with
 * `--text`.
 */
import { type Answer, answerCommandLine } from '@thyi/command-line'

import { COMMAND_LINE } from '#/release/contracts/command-line'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { GitHubCiRunner } from '#/release/infrastructure/github/github-ci-runner'
import { PnpmDependencyAudit } from '#/release/infrastructure/pnpm/pnpm-dependency-audit'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import { NodeProject } from '#/release/infrastructure/project/node-project'
import { FixVulnerabilitiesHandler } from '#/release/slices/fix-vulnerabilities/fix-vulnerabilities.handler'
import { StampSkillsHandler } from '#/release/slices/stamp-skills/stamp-skills.handler'

const refuse = <Code extends string>({
  code,
  problem,
  fix,
}: {
  readonly code: Code
  readonly problem: string
  readonly fix: string
}): Answer<Code> => ({ _tag: 'Refused', fault: { code, problem, fix } })

const root = process.cwd()
const project = new NodeProject(root)

await answerCommandLine(COMMAND_LINE, process.argv.slice(2), {
  'skill stamp': ({ words }) => {
    const version = String(words['version'])
    const answer = new StampSkillsHandler(project, new PnpmWorkspace(root)).execute({ version })

    if (answer._tag === 'Refused') return refuse(answer.error)

    return {
      _tag: 'Done',
      value: { version, written: answer.written },
      text:
        answer.written.length > 0
          ? answer.written.map((path) => `stamped ${path} with ${version}`)
          : [`stamped nothing: every skill is at ${version}`],
    }
  },
  'vulnerability fix': () => {
    const answer = new FixVulnerabilitiesHandler(
      project,
      new PnpmDependencyAudit(root),
      new GitHubCiRunner(root),
      new OxfmtFormatter(root),
    ).execute()

    if (answer._tag === 'Refused') return refuse(answer.error)
    const { _tag: outcome, ...packages } = answer
    const message = COMMAND_LINE.vulnerabilityOutcomes[outcome]

    return {
      _tag: outcome === 'NonePassed' ? 'Stopped' : 'Done',
      value: { outcome, message, ...packages },
      text: [
        message,
        ...Object.entries(packages).flatMap(([what, names]) =>
          names.map((name) => `${what}: ${name}`),
        ),
      ],
    }
  },
})
