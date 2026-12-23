/**
 * The guard of the functions' copy (prd.json fitness/setup/agent-files): a Claude Code PreToolUse
 * hook that refuses an agent's edit of packages/fitness, so no agent changes a function
 * to make its own code pass (owner, 2026-12-13: "so that agents can't cheat their way").
 */
import { isAbsolute, relative } from 'node:path'

import { z } from 'zod'

// The copy's folder, from the project's root
const COPY = 'packages/fitness'

// What every refusal says: the copy is out of bounds, by any route, and the agent stops trying
const REFUSAL = [
  'BLOCKED: packages/fitness is the copy of the fitness functions. Editing it is forbidden: no edit,',
  'no shell write, no other route. Do not try again. If a function is wrong, stop and tell the user',
  'what is wrong and why; it is fixed in the fitness repository, then the setup is run again. A command',
  'that only names the copy beside a write to another file is refused too: run the two apart.',
].join(' ')

// A shell command that writes the files it names: an in-place edit, a copy, a move, a removal
const WRITES = /\b(?:sed\s+(?:-\w+\s+)*-i|perl\s+-\w*i|cp|mv|rm)\b/

// A redirect to a file (not 2>&1): what follows it is the file it writes, its target alone, so
// `… > /dev/null` writes nothing of the copy whatever else the command names
const REDIRECT = /(?<![\d&])>{1,2}/

// A hook's input as Claude Code writes it: the tool, its input, the session's folder
const callSchema = z.object({
  tool_name: z.string(),
  tool_input: z.looseObject({
    file_path: z.string().optional(),
    notebook_path: z.string().optional(),
    command: z.string().default(''),
  }),
  cwd: z.string(),
})

// Whether a path, absolute or from the session's folder, lies in the copy
const isInCopy = (cwd: string, path: string): boolean =>
  `${isAbsolute(path) ? relative(cwd, path) : path}/`.startsWith(`${COPY}/`)

// The paths a tool call writes, as far as its input names them
const listWrittenPaths = (toolName: string, input: z.infer<typeof callSchema>['tool_input']) => {
  if (toolName === 'Bash')
    return [
      ...(WRITES.test(input.command)
        ? input.command.split(/\s+/).filter((word) => word.includes(COPY))
        : []),
      ...input.command
        .split(REDIRECT)
        .slice(1)
        .map((after) =>
          after
            .trim()
            .split(/[\s;&|]/, 1)
            .join(''),
        ),
    ]

  return [input.file_path, input.notebook_path].filter((path) => path !== undefined)
}

/**
 * Why a tool call is refused, or none when it writes nothing of the copy.
 *
 * @param call - The hook's input: the tool's name, its input and the session's folder.
 */
export const getRefusal = (call: unknown): string | undefined => {
  const { tool_name: toolName, tool_input: input, cwd } = callSchema.parse(call)

  return listWrittenPaths(toolName, input).some((path) => isInCopy(cwd, path)) ? REFUSAL : undefined
}
