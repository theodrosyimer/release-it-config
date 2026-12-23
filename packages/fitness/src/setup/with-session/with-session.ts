/**
 * The only way an input schema adds its session fields to its request contract (code-architecture,
 * BACKEND APP RULES): the setup writes this helper into a project with a backend app, beside the
 * project's SessionUserId brand.
 */
import { z } from 'zod'

import type { SessionUserId } from '#/setup/session-user-id/session-user-id'

// The fields of the client's conversation, which come from the request
type ConversationField = 'correlationId' | 'causationId'

// Each field as it is when its output is what the field must give, a schema of that output when it
// is not: the brand for a session field, a string for a conversation field
type SessionFields<Fields> = {
  [Key in keyof Fields]: Key extends ConversationField
    ? z.output<Fields[Key]> extends string
      ? Fields[Key]
      : z.ZodType<string>
    : z.output<Fields[Key]> extends SessionUserId
      ? Fields[Key]
      : z.ZodType<SessionUserId>
}

/**
 * An input schema: its request contract and the session fields the server adds to it.
 *
 * @param contract - The request contract: a command's Request DTO, a query's params, or
 *   `z.object({})` when the request carries nothing.
 * @param fields - The session fields, each a SessionUserId, and correlationId and causationId, each
 *   a string; the compiler refuses any other.
 */
export const withSession = <
  Shape extends z.ZodRawShape,
  Config extends z.core.$ZodObjectConfig,
  const Fields extends z.ZodRawShape & SessionFields<Fields>,
>(
  contract: z.ZodObject<Shape, Config>,
  fields: Fields,
) => contract.extend(fields)
