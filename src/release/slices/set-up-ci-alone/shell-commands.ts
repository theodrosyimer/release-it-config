/**
 * The commands a shell text runs, each as its words. What only holds text is none of them: a comment,
 * a quoted text, which is one word of its command, and a here-document.
 */

/** `<<EOF`, the lines it holds and the word that ends them: what follows it on its line is kept. */
const HERE_DOCUMENT = /<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n(?:[^\n]*\n)*?[ \t]*\2(?=\n|$)/g

/**
 * A comment, a line that goes on, a word with its quoted parts, or what ends a command, in this order:
 * a `#` inside a word starts no comment, and a separator inside quotes ends nothing.
 */
const TOKEN = /#[^\n]*|\\\n|(?:\\.|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|[^\s\\'";&|()`])+|[\n;&|()`]/g

const NO_WORD = /^(?:#|\\\n)/

const SEPARATOR = /^[\n;&|()`]$/

/** What comes before a command and is no part of it: a keyword, or a variable set for it alone. */
const PREFIX = /^(?:if|then|elif|else|while|until|do|time|!|\{|\w+=.*)$/s

const QUOTED = /\\(.)|'([^']*)'|"((?:\\[\s\S]|[^"\\])*)"/g

export const splitCommands = (text: string): Array<Array<string>> => {
  const commands: Array<Array<string>> = []
  let command: Array<string> = []

  for (const [token] of text.replaceAll(HERE_DOCUMENT, '$3').matchAll(TOKEN)) {
    if (NO_WORD.test(token)) continue

    if (SEPARATOR.test(token)) {
      commands.push(command)
      command = []
    } else if (command.length > 0 || !PREFIX.test(token)) {
      command.push(token.replaceAll(QUOTED, '$1$2$3'))
    }
  }

  return [...commands, command]
}
