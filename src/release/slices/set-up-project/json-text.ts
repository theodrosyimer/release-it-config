/**
 * JSON written as oxfmt prints a `.json` file, so a project's format check accepts what the setup
 * writes (`JSON.stringify` puts every array across lines, which oxfmt refuses for
 * `"before:init": ["test -f …"]`): two-space indentation, an object across lines, and an array on
 * one line when that line fits in the project's `printWidth`, across lines otherwise.
 */
const INDENT = '  '

type Line = { indent: string; taken: number; after: number; printWidth: number }

/**
 * One value, printed at `indent`; `taken` is the width the line already holds before it (the
 * indentation and the key), `after` the width that follows it on the same line (a comma).
 */
const printValue = (value: unknown, line: Line): string => {
  if (Array.isArray(value)) return printArray(value, line)

  if (typeof value === 'object' && value !== null) return printObject(value, line)

  return JSON.stringify(value)
}

// printArray and printObject call printValue, which calls them: function declarations, so each
// can be called before its line (the preset's no-use-before-define allows a function).
function printArray(items: Array<unknown>, { indent, taken, after, printWidth }: Line): string {
  if (items.length === 0) return '[]'
  const inner = `${indent}${INDENT}`
  const printed = items.map((item, index) =>
    printValue(item, {
      indent: inner,
      taken: inner.length,
      after: index < items.length - 1 ? 1 : 0,
      printWidth,
    }),
  )
  const inline = `[${printed.join(', ')}]`
  const fits = taken + inline.length + after <= printWidth

  if (fits && !inline.includes('\n')) return inline

  return `[\n${printed.map((item) => `${inner}${item}`).join(',\n')}\n${indent}]`
}

function printObject(object: object, { indent, printWidth }: Line): string {
  const entries = Object.entries(object)

  if (entries.length === 0) return '{}'
  const inner = `${indent}${INDENT}`
  const lines = entries.map(([key, value], index) => {
    const label = `${JSON.stringify(key)}: `
    const after = index < entries.length - 1 ? 1 : 0
    const taken = inner.length + label.length

    return `${inner}${label}${printValue(value, { indent: inner, taken, after, printWidth })}`
  })

  return `{\n${lines.join(',\n')}\n${indent}}`
}

/** The file's text: the value printed as oxfmt prints it at `printWidth`, ending with a newline. */
export const toJsonText = (value: unknown, printWidth: number): string =>
  `${printValue(value, { indent: '', taken: 0, after: 0, printWidth })}\n`
