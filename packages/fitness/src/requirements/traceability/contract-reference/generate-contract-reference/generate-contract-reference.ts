/**
 * A package's contract reference, generated from its recorded contract alone
 * (rules/package-contract-and-its-reference.md): what the record holds is what the page says,
 * so the page shows what the contract makes possible and nothing behind it. A schema becomes a
 * table of its fields; a union, one section per form; the data that is no schema, a list. Where
 * the page goes and every word it adds of its own are its configuration,
 * `generate-contract-reference.config.ts`.
 */
import { z } from 'zod'

import {
  type JsonSchemaNode,
  type RecordPart,
  getRecordParts,
} from '#/helpers/json-schema-node/json-schema-node'

/** What the contract reference's generator does, set in one place: `generate-contract-reference.config.ts`. */
export type ContractReferenceConfig = {
  /** Where each package's page is written, from the package's folder. */
  pagePath: string
  /** The page's first line, which says it is generated and must not be edited. */
  generatedLine: string
  /** The page's title; `{package}` is the package's name. */
  title: string
  /** The sentence under the title; `{package}` is the package's name. */
  introduction: string
  /** The head of a schema's table, one word per column. */
  columns: { field: string; type: string; required: string; description: string }
  /** What a field's row says when it is required, and when it is not. */
  required: { yes: string; no: string }
  /** What follows a union's description, before its forms. */
  formsIntroduction: string
  /** What opens the description of a field that belongs to one form; `{key}` (the discriminator by its dotted place) and `{value}` name the form. */
  formCondition: string
  /** How the plain data shows an empty value. */
  emptyValue: string
}

/** `<` and `>` outside code spans, so a word such as `<request.json>` is shown, never read as HTML. */
const escapeText = (text: string): string =>
  text
    .split('`')
    .map((segment, index) =>
      index % 2 === 1 ? segment : segment.replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    )
    .join('`')

/** A table cell holds no bare `|`, even in a code span. */
const escapeCell = (text: string): string => escapeText(text).replaceAll('|', '\\|')

/** `startRunRequest` → `Start run request`. */
const getTitle = (name: string): string => {
  const words = name.replaceAll(/([A-Z])/g, ' $1').toLowerCase()

  return `${words.charAt(0).toUpperCase()}${words.substring(1)}`
}

/** Zod writes a safe integer's bounds on every integer: they say nothing a reader needs. */
const getMinimum = (node: JsonSchemaNode): number | undefined =>
  node.minimum === Number.MIN_SAFE_INTEGER ? undefined : node.minimum
const getMaximum = (node: JsonSchemaNode): number | undefined =>
  node.maximum === Number.MAX_SAFE_INTEGER ? undefined : node.maximum

const getConstraints = (node: JsonSchemaNode): Array<string> => {
  const constraints: Array<string> = []
  const minimum = getMinimum(node)
  const maximum = getMaximum(node)

  if (node.minLength === 1) constraints.push('not empty')

  if (node.minLength !== undefined && node.minLength > 1)
    constraints.push(`at least ${node.minLength} characters`)

  if (minimum !== undefined && maximum !== undefined)
    constraints.push(`from ${minimum} to ${maximum}`)

  if (minimum !== undefined && maximum === undefined) constraints.push(`at least ${minimum}`)

  if (node.exclusiveMinimum !== undefined) constraints.push(`greater than ${node.exclusiveMinimum}`)

  if (node.minItems !== undefined) constraints.push(`at least ${node.minItems}`)

  return constraints
}

const getBaseType = (node: JsonSchemaNode): string => {
  if (node.type === 'array')
    return `array of ${node.items === undefined ? 'any' : getTypeText(node.items)}`
  const values = node.additionalProperties

  if (node.type === 'object' && node.propertyNames !== undefined && typeof values === 'object') {
    return `map from ${getTypeText(node.propertyNames)} to ${getTypeText(values)}`
  }

  if (node.format !== undefined) return node.format

  if (Array.isArray(node.type)) return node.type.join(' or ')
  const base = node.type ?? 'any'

  return node.pattern === undefined ? base : `${base} matching \`${node.pattern}\``
}

/**
 * A field's type as a reader says it: its constant, its values, its forms, or its type with its
 * limits. A function declaration, so the helpers above may call it before its line: the type of an
 * array, a map or a union is the type of what it holds.
 */
function getTypeText(node: JsonSchemaNode): string {
  if (node.const !== undefined) return `\`${JSON.stringify(node.const)}\``

  if (node.enum !== undefined)
    return node.enum.map((value) => `\`${JSON.stringify(value)}\``).join(' | ')
  const forms = node.anyOf ?? node.oneOf

  if (forms !== undefined) return getFormsText(forms)

  return [getBaseType(node), ...getConstraints(node)].join(', ')
}

/** The field every form of a union fixes to its own constant, `_tag` or `target`: what tells the forms apart. */
const findDiscriminator = (forms: Array<JsonSchemaNode>): string | undefined => {
  const [first, ...others] = forms

  if (first === undefined || others.length === 0) return undefined

  return Object.keys(first.properties ?? {}).find((key) =>
    forms.every((form) => form.properties?.[key]?.const !== undefined),
  )
}

const getConstText = (form: JsonSchemaNode, key: string): string =>
  `\`${JSON.stringify(form.properties?.[key]?.const)}\``

function getFormsText(forms: Array<JsonSchemaNode>): string {
  const key = findDiscriminator(forms)

  if (key === undefined) return forms.map(getTypeText).join(' or ')

  return `one of ${forms.map((form) => getConstText(form, key)).join(', ')} (by \`${key}\`)`
}

const getPlace = (parent: string, name: string): string =>
  parent === '' ? name : `${parent}.${name}`

/** The rows of the fields under a node: its own, then those of its items, its map's values and its forms, each form's rows saying which form they belong to. */
const getFieldRows = (
  config: ContractReferenceConfig,
  node: JsonSchemaNode,
  parent: string,
  condition: string,
): Array<string> => {
  const fields = Object.entries(node.properties ?? {}).flatMap(([name, field]) => {
    const place = getPlace(parent, name)
    const required =
      node.required?.includes(name) === true ? config.required.yes : config.required.no
    const row = `| \`${place}\` | ${escapeCell(getTypeText(field))} | ${required} | ${escapeCell(`${condition}${field.description ?? ''}`)} |`

    return [row, ...getFieldRows(config, field, place, condition)]
  })
  const values = node.additionalProperties

  return [
    ...fields,
    ...(node.items === undefined ? [] : getFieldRows(config, node.items, `${parent}[]`, condition)),
    ...(typeof values === 'object'
      ? getFieldRows(config, values, getPlace(parent, '<key>'), condition)
      : []),
    ...getFormRows(config, [...(node.anyOf ?? []), ...(node.oneOf ?? [])], parent, condition),
  ]
}

function getFormRows(
  config: ContractReferenceConfig,
  forms: Array<JsonSchemaNode>,
  parent: string,
  condition: string,
): Array<string> {
  const key = findDiscriminator(forms)

  return forms.flatMap((form) => {
    if (key === undefined) return getFieldRows(config, form, parent, condition)
    const formCondition = config.formCondition
      .replaceAll('{key}', getPlace(parent, key))
      .replaceAll('{value}', getConstText(form, key))

    return getFieldRows(config, form, parent, `${condition}${formCondition}`)
  })
}

const getTable = (config: ContractReferenceConfig, node: JsonSchemaNode): string => {
  const { field, type, required, description } = config.columns
  const head = [
    `| ${field} | ${type} | ${required} | ${description} |`,
    '| --- | --- | --- | --- |',
  ]

  return [...head, ...getFieldRows(config, node, '', ''), ''].join('\n')
}

/** A form's section is named by its discriminator's constant, `NoRun` for example, else by its rank. */
const getFormTitle = (form: JsonSchemaNode, index: number, key: string | undefined): string =>
  key === undefined ? `Form ${index + 1}` : `\`${String(form.properties?.[key]?.const)}\``

const getSchemaSection = (
  config: ContractReferenceConfig,
  name: string,
  schema: JsonSchemaNode,
): string => {
  const description = escapeText(schema.description ?? '')
  const forms = schema.oneOf ?? schema.anyOf

  if (forms === undefined)
    return `${getTitle(name)}\n\n${description}\n\n${getTable(config, schema)}`
  const key = findDiscriminator(forms)
  const sections = forms.map(
    (form, index) =>
      `### ${getFormTitle(form, index, key)}\n\n${escapeText(form.description ?? '')}\n\n${getTable(config, form)}`,
  )

  return `${getTitle(name)}\n\n${description} ${config.formsIntroduction}\n\n${sections.join('\n')}`
}

const dataObjectSchema = z.record(z.string(), z.unknown())
const dataListSchema = z.array(z.unknown())

/** A value that is no object, as words: a list of codes, a number, a sentence, or the empty value's words. */
const getValueText = (config: ContractReferenceConfig, value: unknown): string => {
  const list = dataListSchema.safeParse(value)

  if (list.success) return list.data.map((item) => `\`${String(item)}\``).join(', ')

  if (value === '') return config.emptyValue

  return escapeText(String(value))
}

const getDataLines = (
  config: ContractReferenceConfig,
  data: Record<string, unknown>,
  depth: number,
): Array<string> =>
  Object.entries(data).flatMap(([key, value]) => {
    const indent = '  '.repeat(depth)
    const inner = dataObjectSchema.safeParse(value)

    if (!inner.success) return [`${indent}- **${key}**: ${getValueText(config, value)}`]

    return [`${indent}- **${key}**:`, ...getDataLines(config, inner.data, depth + 1)]
  })

const getDataSection = (config: ContractReferenceConfig, name: string, data: unknown): string => {
  const object = dataObjectSchema.safeParse(data)
  const body = object.success
    ? getDataLines(config, object.data, 0).join('\n')
    : getValueText(config, data)

  return `${getTitle(name)}\n\n${body}\n`
}

const getSection = (config: ContractReferenceConfig, part: RecordPart): string =>
  part._tag === 'Schema'
    ? getSchemaSection(config, part.name, part.schema)
    : getDataSection(config, part.name, part.data)

export const generateContractReference = ({
  packageName,
  record,
  config,
}: {
  packageName: string
  record: unknown
  config: ContractReferenceConfig
}): string => {
  const head = [
    config.generatedLine,
    '',
    `# ${config.title.replaceAll('{package}', packageName)}`,
    '',
    config.introduction.replaceAll('{package}', packageName),
    '',
  ].join('\n')

  return `${head}${getRecordParts(record)
    .map((part) => `\n## ${getSection(config, part)}`)
    .join('')}`
}
