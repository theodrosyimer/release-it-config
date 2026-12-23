/**
 * The session's user id (code-architecture, BACKEND APP RULES): a Zod brand only the
 * @SessionUserId() decorator mints. Fitness's setup writes this file into each context home's
 * core/types, beside the withSession helper that imports it; here the helper is type-checked
 * against it.
 */
import { z } from 'zod'

export const sessionUserIdSchema = z.string().brand<'SessionUserId'>()

export type SessionUserId = z.infer<typeof sessionUserIdSchema>
