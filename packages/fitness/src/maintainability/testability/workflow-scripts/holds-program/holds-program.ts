/**
 * Whether the text a step of a workflow gives the shell is a program, not one command (prd.json
 * fitness/maintainability/testability/workflow-scripts).
 */

// What the shell reads as a whole: a text in quotes, a character \ escapes, among them the end of a line
// a command goes on after, and a comment
const WHOLE = /'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\[\s\S]|(?<=^|[\s;|&(])#.*/g

// A value GitHub writes into the text before the shell reads it
const EXPRESSION = /\$\{\{[\s\S]*?\}\}/g

// What parts two commands: a line, ;, &&, ||, a pipe, and a & that is no part of a redirection
const SEPARATOR = /\n|;|&&|\|\|?|(?<![<>])&(?!>)/

// A command inside another: $(…), `…`, never the arithmetic of $((…))
const SUBSTITUTION = /`|\$\((?!\()/

const readWhole = (whole: string): string => {
  if (whole.startsWith('#') || whole === '\\\n') return ' '

  // The shell runs a command inside double quotes, never inside single ones
  return whole.startsWith('"') && SUBSTITUTION.test(whole.replaceAll(/\\./g, '')) ? '$(' : 'text'
}

/**
 * Whether a text of the shell holds more than one command.
 *
 * @param text - What the step runs.
 */
export const holdsProgram = (text: string): boolean => {
  const read = text.replaceAll(EXPRESSION, 'value').replaceAll(WHOLE, readWhole)

  return (
    SUBSTITUTION.test(read) ||
    read.split(SEPARATOR).filter((command) => command.trim() !== '').length > 1
  )
}
