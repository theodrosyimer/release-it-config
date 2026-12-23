/**
 * What the fitness functions read of a recorded JSON Schema (the subset `z.toJSONSchema` writes), parsed
 * once at the boundary so the checks and the contract reference's generator work on a typed value.
 */
import { z } from 'zod'

export type JsonSchemaNode = {
  description?: string | undefined
  /** One type, or several: a nullable string is `["string", "null"]`. */
  type?: string | Array<string> | undefined
  format?: string | undefined
  pattern?: string | undefined
  const?: unknown
  enum?: Array<unknown> | undefined
  minLength?: number | undefined
  minItems?: number | undefined
  minimum?: number | undefined
  maximum?: number | undefined
  exclusiveMinimum?: number | undefined
  properties?: Record<string, JsonSchemaNode> | undefined
  required?: Array<string> | undefined
  items?: JsonSchemaNode | undefined
  propertyNames?: JsonSchemaNode | undefined
  additionalProperties?: JsonSchemaNode | boolean | undefined
  anyOf?: Array<JsonSchemaNode> | undefined
  oneOf?: Array<JsonSchemaNode> | undefined
  allOf?: Array<JsonSchemaNode> | undefined
}

// A recursive Zod schema needs the getter form (Zod 4's own way): the only getters of this package.
export const jsonSchemaNodeSchema: z.ZodType<JsonSchemaNode> = z.looseObject({
  description: z.string().optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  format: z.string().optional(),
  pattern: z.string().optional(),
  const: z.unknown().optional(),
  enum: z.array(z.unknown()).optional(),
  minLength: z.number().optional(),
  minItems: z.number().optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  exclusiveMinimum: z.number().optional(),
  get properties() {
    return z.record(z.string(), jsonSchemaNodeSchema).optional()
  },
  required: z.array(z.string()).optional(),
  get items() {
    return jsonSchemaNodeSchema.optional()
  },
  get propertyNames() {
    return jsonSchemaNodeSchema.optional()
  },
  get additionalProperties() {
    return z.union([jsonSchemaNodeSchema, z.boolean()]).optional()
  },
  get anyOf() {
    return z.array(jsonSchemaNodeSchema).optional()
  },
  get oneOf() {
    return z.array(jsonSchemaNodeSchema).optional()
  },
  get allOf() {
    return z.array(jsonSchemaNodeSchema).optional()
  },
})

/** A part of a record that is a schema: it names its draft. A part that is plain data does not. */
const recordedSchemaSchema = z.looseObject({ $schema: z.string() })

const recordSchema = z.record(z.string(), z.unknown())

export type RecordPart =
  | { _tag: 'Schema'; name: string; schema: JsonSchemaNode }
  | { _tag: 'Data'; name: string; data: unknown }

/** A record's parts, in its order: each a schema or plain data. */
export const getRecordParts = (record: unknown): Array<RecordPart> =>
  Object.entries(recordSchema.parse(record)).map(([name, value]) =>
    recordedSchemaSchema.safeParse(value).success
      ? { _tag: 'Schema', name, schema: jsonSchemaNodeSchema.parse(value) }
      : { _tag: 'Data', name, data: value },
  )
