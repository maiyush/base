import { ROLE } from '../../enums/auth.js'
import { MESSAGE_LOCALES, objectId, z } from '../../validator.js'

/**
 * Whoever acts (_standards/backend.md §4.3): the authentication middleware validates
 * the token claims against this schema and leaves the `actor` on the request; the
 * controller passes it on in the use-case payload. The type is born here, never from the
 * model nor from a retyped `type`.
 *
 * No `teamId`: this API's tenant is the workspace, chosen per request
 * through the `X-Workspace` header and checked against the membership in the middleware;
 * it is not session data.
 */
export const ActorValidator = z.object({
  id: objectId(),
  email: z.email(),
  roles: z.array(z.enum(ROLE)),
  locale: z.enum(MESSAGE_LOCALES),
})

export type Actor = z.infer<typeof ActorValidator>
