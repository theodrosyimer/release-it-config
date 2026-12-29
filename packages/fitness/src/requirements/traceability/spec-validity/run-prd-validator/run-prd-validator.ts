/**
 * One run of the prd skill's validator (prd.json fitness/requirements/traceability/spec-validity), the
 * one this machine holds: its entry point, run in place on every prd.json at once.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { parseJson } from '#/helpers/parse-json/parse-json'

export type ValidatorAnswer =
  /** This machine holds no prd skill, as in CI. */
  | { readonly _tag: 'NoSkill' }
  /** The entry point printed no JSON: the first line of its standard error. */
  | { readonly _tag: 'NoJson'; readonly error: string }
  | { readonly _tag: 'Valid' }
  /** Its fault, each path from the project's root. */
  | {
      readonly _tag: 'Refused'
      readonly code: string
      readonly problem: string
      readonly fix?: string
      readonly paths: ReadonlyArray<string>
      readonly failures: ReadonlyArray<ValidatorFailure>
    }

/** One rule the validator says is broken, its path `<file>#<JSON Pointer>`. */
export type ValidatorFailure = {
  readonly rule: string
  readonly path: string
  readonly problem: string
  readonly fix?: string
  readonly see: string
}

// The skill's one entry point (rules/skills-name-their-entry-points.md)
const ENTRY_POINT = '.claude/skills/dev__prd/bin/prd.ts'

const failureSchema = z.object({
  rule: z.string(),
  path: z.string(),
  problem: z.string(),
  fix: z.string().exactOptional(),
  see: z.string(),
})

const answerSchema = z.union([
  z.object({ valid: z.literal(true) }),
  z.object({
    error: z.object({
      code: z.string(),
      problem: z.string(),
      fix: z.string().exactOptional(),
      paths: z.array(z.string()).default([]),
      failures: z.array(failureSchema).default([]),
    }),
  }),
])

/**
 * Runs the validator once.
 *
 * @param root - The project's root, the folder the validator runs in.
 * @param paths - Every prd.json, each from the root.
 * @param home - The home folder of the machine's user, which holds the skill.
 */
export const runPrdValidator = (
  root: string,
  paths: ReadonlyArray<string>,
  home: string,
): ValidatorAnswer => {
  const entry = join(home, ENTRY_POINT)

  if (!existsSync(entry)) return { _tag: 'NoSkill' }
  const run = spawnSync(
    process.execPath,
    [entry, 'spec', 'validate', ...paths.map((path) => join(root, path))],
    { cwd: root, encoding: 'utf8', maxBuffer: Number.POSITIVE_INFINITY },
  )
  const answer = answerSchema.safeParse(parseJson(run.stdout)).data

  if (answer === undefined) return { _tag: 'NoJson', error: run.stderr.split('\n')[0] ?? '' }

  if ('valid' in answer) return { _tag: 'Valid' }
  // The validator names each file as it was given: from the machine's root
  const fromRoot = (path: string): string =>
    path.startsWith(`${root}/`) ? path.substring(root.length + 1) : path
  const { paths: stopped, failures, ...fault } = answer.error

  return {
    _tag: 'Refused',
    ...fault,
    paths: stopped.map(fromRoot),
    failures: failures.map((failure) => ({ ...failure, path: fromRoot(failure.path) })),
  }
}
