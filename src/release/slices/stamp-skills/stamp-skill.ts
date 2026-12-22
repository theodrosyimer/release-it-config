/**
 * A skill's `SKILL.md` with a version as its `metadata.version`, every other byte as it was: the
 * text is changed in place, never printed again from its YAML, which would move its lines.
 */
import { isMap, isScalar, parseDocument } from 'yaml'

/** The front matter: the lines between the first two `---` lines. */
const FRONT_MATTER_PATTERN = /^---\n([\s\S]*?\n)---(?:\n|$)/

const OPENING_LENGTH = '---\n'.length

/** The text stamped, or none when it has no front matter to hold the version. */
export const stampSkill = (text: string, version: string): string | undefined => {
  const frontMatter = FRONT_MATTER_PATTERN.exec(text)?.[1]

  if (frontMatter === undefined) return undefined
  const replace = (start: number, end: number, written: string): string =>
    `${text.substring(0, OPENING_LENGTH + start)}${written}${text.substring(OPENING_LENGTH + end)}`
  const document = parseDocument(frontMatter)
  const current = document.getIn(['metadata', 'version'], true)

  if (isScalar(current) && current.range != null)
    return replace(current.range[0], current.range[1], `'${version}'`)
  const metadata = document.get('metadata', true)

  // Before its first field, at that field's own indentation
  if (isMap(metadata) && metadata.range != null) {
    const [start] = metadata.range
    const indentation = ' '.repeat(start - (frontMatter.lastIndexOf('\n', start - 1) + 1))

    return replace(start, start, `version: '${version}'\n${indentation}`)
  }

  return replace(frontMatter.length, frontMatter.length, `metadata:\n  version: '${version}'\n`)
}
