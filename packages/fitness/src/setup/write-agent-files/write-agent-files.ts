/**
 * What an agent working in a set-up project is given (prd.json fitness/setup/agent-files): the
 * skill that teaches it the command line, where Claude Code reads a project's skills, and the
 * project's Claude Code settings that keep it from editing the copy: a deny rule on every
 * file-writing tool, which the sandbox also applies to every sandboxed shell write, the sandbox
 * itself, and the guard's hook, which tells the agent to stop.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { z } from 'zod'

import { FITNESS_ROOT } from '#/setup/copy-functions/copy-functions'

/** Where Claude Code reads a project's skills. */
export const SKILL_FOLDER = '.claude/skills/fitness'

/** The project's Claude Code settings. */
export const SETTINGS_PATH = '.claude/settings.json'

// The rules that refuse every file-writing tool on the copy's own files; with the sandbox on,
// Claude Code also refuses a sandboxed command's write there (measured 2026-12-13, Claude Code
// 2.1.346). Never its node_modules: a rule on all of packages/fitness made the sandboxed
// pnpm install fail to link the copy's dependencies (measured on deploy-platform, 2026-12-13)
const DENY_RULES = [
  'Edit(/packages/fitness/src/**)',
  'Edit(/packages/fitness/package.json)',
  'Edit(/packages/fitness/fitness.copy.json)',
]

// A deny rule the setup writes or wrote on the copy, replaced on every run
const isCopyRule = (rule: string): boolean => rule.startsWith('Edit(/packages/fitness/')

// The command that runs the copy's guard
const GUARD_COMMAND =
  'node "$CLAUDE_PROJECT_DIR"/packages/fitness/src/setup/guard-copy/guard-copy.cli.ts'

// The guard's hook: the tools that write files, and the guard
const GUARD_HOOK = {
  matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash',
  hooks: [{ type: 'command', command: GUARD_COMMAND }],
}

// The settings as written, every field kept in its order
const settingsFileSchema = z.record(z.string(), z.unknown())

// The parts of the settings the setup joins, each read with what it already holds
const settingsSchema = z.looseObject({
  permissions: z.looseObject({ deny: z.array(z.string()).default([]) }).default({ deny: [] }),
  hooks: z
    .looseObject({
      PreToolUse: z
        .array(z.looseObject({ hooks: z.array(z.looseObject({ command: z.string().optional() })) }))
        .default([]),
    })
    .default({ PreToolUse: [] }),
  sandbox: z.looseObject({}).default({}),
})

// Joins the deny rule, the sandbox and the guard's hook to the project's settings, in place of
// what a previous run joined
const joinSettings = (root: string): void => {
  const file = join(root, SETTINGS_PATH)
  const written = settingsFileSchema.parse(
    existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {},
  )
  const { permissions, hooks, sandbox } = settingsSchema.parse(written)
  const otherHooks = hooks.PreToolUse.filter(
    (entry) => !entry.hooks.some((hook) => hook.command === GUARD_COMMAND),
  )

  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(
    file,
    `${JSON.stringify(
      {
        ...written,
        permissions: {
          ...permissions,
          deny: [...permissions.deny.filter((rule) => !isCopyRule(rule)), ...DENY_RULES],
        },
        hooks: { ...hooks, PreToolUse: [...otherHooks, GUARD_HOOK] },
        sandbox: { ...sandbox, enabled: true },
      },
      null,
      2,
    )}\n`,
  )
}

/**
 * Writes fitness's skill into a project, in place of the one a previous run wrote, and joins the
 * deny rule, the sandbox and the guard's hook to its Claude Code settings.
 *
 * @param root - The project's root.
 */
export const writeAgentFiles = (root: string): void => {
  rmSync(join(root, SKILL_FOLDER), { recursive: true, force: true })
  cpSync(join(FITNESS_ROOT, 'skills/fitness'), join(root, SKILL_FOLDER), { recursive: true })
  joinSettings(root)
}
